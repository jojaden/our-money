-- 030 플랜의 돈 오감 — 이번 달만 쉬기, 대신 낸 돈 갚기, 월급 말고 들어온 돈.
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전하다.
-- 웹 앱을 배포하기 전에 먼저 실행한다(029 까지 실행한 프로젝트). 기존 줄은 고치지 않는다.

-- ---------- 이번 달만 쉬기 ----------
-- 줄을 지우면 일부러 뺀 것인지 원래 없던 것인지 알 수 없어 다음 달에 돌아오지 못한다. 줄과 금액은 남기고 계산에서만 뺀다.
alter table public.month_items add column if not exists skipped boolean not null default false;

-- ---------- 상대가 대신 낸 개인 항목을 언제 갚는가 ----------
-- 비우면 그냥 내주기, 0 이면 같은 플랜 달, 1 이면 다음 플랜 달의 주인 월급날.
alter table public.plan_items add column if not exists repay_in smallint;
alter table public.plan_items drop constraint if exists plan_items_repay_check;
alter table public.plan_items add constraint plan_items_repay_check check (repay_in is null or (repay_in in (0, 1) and funded_by is not null and payer in ('a', 'b') and funded_by <> payer));
alter table public.month_items add column if not exists repay_in smallint;
alter table public.month_items drop constraint if exists month_items_repay_check;
alter table public.month_items add constraint month_items_repay_check check (repay_in is null or (repay_in in (0, 1) and funded_by is not null and payer in ('a', 'b') and funded_by <> payer));

-- ---------- 체크: 갚기·비상금 꺼내기·미리 옮기기 ----------
alter table public.checks drop constraint if exists checks_kind_check;
alter table public.checks add constraint checks_kind_check check (kind in ('transfer', 'card', 'settle', 'event', 'move'));

-- ---------- 월급 말고 들어온 돈 ----------
-- 분담 비율에는 넣지 않고 그 사람의 남는 돈에만 더한다. 예전 months.extra_income 은 주인이 없는 합계로 남는다.
create table if not exists public.month_inflows (
  id text primary key,
  month text not null constraint month_inflows_month_fk references public.months(id) on delete cascade,
  person text not null,
  kind text not null,
  amount bigint not null,
  name text not null default '',
  -- withdraw: 꺼낼 통장과, 모은 돈이 줄어드는 저축 목표 (없을 수 있다)
  account_id text constraint month_inflows_account_fk references public.accounts(id) on delete set null,
  plan_item_id text constraint month_inflows_plan_fk references public.plan_items(id) on delete set null,
  rev integer not null default 1,
  created_at timestamptz not null default now(),
  created_by text check (created_by in ('a', 'b')),
  updated_at timestamptz not null default now(),
  updated_by text check (updated_by in ('a', 'b')),
  constraint month_inflows_ok check (
    char_length(id) between 1 and 40
    and person in ('a', 'b')
    and kind in ('extra', 'withdraw')
    and amount between 1 and 1000000000
    and char_length(name) <= 40
    and (kind = 'withdraw' or (account_id is null and plan_item_id is null))
    and rev between 1 and 1000000000
  )
);
comment on table public.month_inflows is '그달에 월급 말고 한 사람에게 들어온 돈 — extra 더 들어온 돈(상여금 등), withdraw 저축·비상금에서 꺼낸 돈 (migrations/030)';

-- 접근: 멤버만, 익명 키는 아무것도
alter table public.month_inflows enable row level security;
drop policy if exists "members only" on public.month_inflows;
create policy "members only" on public.month_inflows for all to authenticated
  using ((select public.is_member())) with check ((select public.is_member()));
revoke all on public.month_inflows from anon;
revoke truncate, trigger, references on public.month_inflows from authenticated;
grant select, insert, update, delete on public.month_inflows to authenticated;

-- rev·누가 언제 / 바뀐 기록 / 한 번에 너무 많이 고치거나 지우기 막기
drop trigger if exists stamp on public.month_inflows;
create trigger stamp before insert or update on public.month_inflows for each row execute function public.stamp_row();
drop trigger if exists log_change on public.month_inflows;
create trigger log_change after insert or update or delete on public.month_inflows for each row execute function public.log_change();
drop trigger if exists guard_bulk_delete on public.month_inflows;
create trigger guard_bulk_delete after delete on public.month_inflows referencing old table as old_rows for each statement execute function public.guard_bulk();
drop trigger if exists guard_bulk_update on public.month_inflows;
create trigger guard_bulk_update after update on public.month_inflows referencing new table as new_rows for each statement execute function public.guard_bulk();

-- 실시간
do $$
begin
  alter publication supabase_realtime add table public.month_inflows;
exception when duplicate_object then null;
end $$;

-- ---------- apply_batch: 쓸 수 있는 표에 month_inflows (014 의 함수와 같고 표 목록만 다르다) ----------
create or replace function public.apply_batch(ops jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  -- 019 에서 nudges, 030 에서 month_inflows 를 더했다
  writable constant text[] := array['settings','accounts','plan_items','months','month_items','checks','categories','spendings','events','nudges','month_inflows'];
  chunk constant int := 200;
  op jsonb;
  t text;
  n bigint;
  grp record;
  part jsonb;
  cols text;
  sets text;
  got jsonb;
  saved jsonb;
  out jsonb := '[]';
begin
  if jsonb_typeof(ops) is distinct from 'array' then
    raise exception 'ops must be an array' using errcode = '22023';
  end if;
  if (select coalesce(sum(coalesce(jsonb_array_length(o -> 'rows'), 0) + coalesce(jsonb_array_length(o -> 'ids'), 0)), 0)
        from jsonb_array_elements(ops) o) > 500 then
    raise exception 'too many rows in one batch (limit 500)' using errcode = 'OM413';
  end if;

  for op in select value from jsonb_array_elements(ops) loop
    t := op ->> 'table';
    if t is null or not (t = any (writable)) then
      raise exception 'table % is not writable', t using errcode = '42501';
    end if;

    if op ->> 'op' = 'delete' then
      if t = 'settings' then
        raise exception 'settings cannot be deleted' using errcode = '42501';
      end if;
      execute format('with d as (delete from public.%I where id = any ($1) returning 1) select count(*) from d', t)
        into n using array(select jsonb_array_elements_text(op -> 'ids'));
      out := out || jsonb_build_array(jsonb_build_object('table', t, 'deleted', n));

    elsif op ->> 'op' = 'upsert' then
      if jsonb_typeof(op -> 'rows') is distinct from 'array' then
        raise exception 'rows must be an array' using errcode = '22023';
      end if;
      if exists (select 1 from jsonb_array_elements(op -> 'rows') r
                  where jsonb_typeof(r) is distinct from 'object' or not (r ? 'id')) then
        raise exception 'each row needs an id' using errcode = '22023';
      end if;
      if (select count(*) <> count(distinct r ->> 'id') from jsonb_array_elements(op -> 'rows') r) then
        raise exception 'same id twice in one % upsert', t using errcode = '22023';
      end if;

      saved := '[]';
      -- 보낸 칸 구성이 같은 줄끼리 (칸 목록은 구성마다 한 번만 찾는다)
      for grp in
        select k.keys, jsonb_agg(r order by r ->> 'id') as rows
          from jsonb_array_elements(op -> 'rows') r
          cross join lateral (select array_agg(key order by key) as keys from jsonb_object_keys(r) key) k
         group by k.keys
         order by min(r ->> 'id')
      loop
        select string_agg(format('%I', a.attname), ', ' order by a.attnum),
               string_agg(format('%1$I = excluded.%1$I', a.attname), ', ' order by a.attnum)
          into cols, sets
          from pg_attribute a
         where a.attrelid = format('public.%I', t)::regclass
           and a.attnum > 0 and not a.attisdropped
           and a.attname = any (grp.keys);
        -- 200줄씩, id 순서대로
        for part in
          select jsonb_agg(e.value order by e.ord)
            from jsonb_array_elements(grp.rows) with ordinality e(value, ord)
           group by (e.ord - 1) / chunk
           order by min(e.ord)
        loop
          execute format(
            'with w as (insert into public.%1$I as x (%2$s) select %2$s from jsonb_populate_recordset(null::public.%1$I, $1) order by id '
            'on conflict (id) do %3$s returning to_jsonb(x.*) as j) select coalesce(jsonb_agg(j), ''[]''::jsonb) from w',
            t, cols,
            case when coalesce((op ->> 'ignore_duplicates')::boolean, false) then 'nothing' else 'update set ' || sets end
          ) into got using part;
          saved := saved || got;
        end loop;
      end loop;
      out := out || jsonb_build_array(jsonb_build_object('table', t, 'rows', saved));

    else
      raise exception 'unknown op %', op ->> 'op' using errcode = '22023';
    end if;
  end loop;
  return out;
end $$;

revoke execute on function public.apply_batch(jsonb) from public, anon;
grant execute on function public.apply_batch(jsonb) to authenticated;
