-- 031 결혼 준비 — 항목, 나눠 내는 결제, 할 일.
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전하다.
-- 웹을 먼저 배포해도 된다: 이 파일을 실행하기 전에는 결혼 준비가 화면에 나오지 않는다. 기존 줄은 고치지 않는다.

-- ---------- 항목 ----------
create table if not exists public.wedding_items (
  id text primary key,
  name text not null,
  -- 묶음 이름 (예식장·예복…). 화면이 이름으로 모은다
  group_name text not null,
  -- 금액이 정해졌는가. 정해졌으면 min 과 max 가 같다
  confirmed boolean not null default false,
  amount_min bigint not null,
  amount_max bigint not null,
  -- 인원 × 한 사람 값으로 적은 항목. 곱한 값이 금액이다
  people int,
  unit_price bigint,
  timing text not null default 'before',
  source text not null default 'ours',
  -- 예비비: 금액에는 들지만 낼 것으로 세지 않는다
  reserve boolean not null default false,
  note text not null default '',
  sort int not null default 0,
  rev integer not null default 1,
  created_at timestamptz not null default now(),
  created_by text check (created_by in ('a', 'b')),
  updated_at timestamptz not null default now(),
  updated_by text check (updated_by in ('a', 'b')),
  constraint wedding_items_ok check (
    char_length(id) between 1 and 40
    and char_length(btrim(name)) between 1 and 40
    and char_length(btrim(group_name)) between 1 and 20
    and char_length(note) <= 200
    and timing in ('before', 'day', 'after')
    and source in ('ours', 'gift')
    and rev between 1 and 1000000000
  ),
  constraint wedding_items_amount_ok check (
    amount_min between 0 and 1000000000
    and amount_max between amount_min and 1000000000
    and (not confirmed or amount_min = amount_max)
    and (people is null) = (unit_price is null)
    and (people is null or (people between 1 and 10000 and unit_price between 0 and 1000000000
      and amount_min = people * unit_price and amount_max = amount_min))
  )
);
comment on table public.wedding_items is '결혼 준비 항목 — 묶음·예상/확정 금액(min~max 또는 인원×단가)·언제(before 식 전, day 식 당일, after 식 뒤)·어떤 돈(ours 우리 돈, gift 축의금) (migrations/031)';

-- ---------- 결제 ----------
create table if not exists public.wedding_payments (
  id text primary key,
  item_id text not null constraint wedding_payments_item_fk references public.wedding_items(id) on delete restrict,
  -- 계약금·중도금·잔금. 비우면 항목 이름으로 보인다
  name text not null default '',
  -- 낼 금액. null 은 '나머지 전부'(항목 금액에서 낸 돈과 금액을 정한 줄을 뺀 것)이고 항목마다 'r:<item_id>' 한 줄뿐이다
  amount bigint,
  due_on date,
  pay_kind text,
  account_id text constraint wedding_payments_account_fk references public.accounts(id) on delete set null,
  installment_months smallint not null default 1,
  paid_on date,
  paid_amount bigint,
  -- 낸 사람은 기록만 한다. 정산에 쓰지 않는다
  paid_by text,
  -- 가계부에서 옮긴 지출. 이어진 지출은 생활비·예산·정산에서 빠진다. 옛 앱에서 지우면 취소 알림을 확인할 근거가 사라져 막는다
  spending_id text constraint wedding_payments_spending_fk references public.spendings(id) on delete restrict,
  sort int not null default 0,
  rev integer not null default 1,
  created_at timestamptz not null default now(),
  created_by text check (created_by in ('a', 'b')),
  updated_at timestamptz not null default now(),
  updated_by text check (updated_by in ('a', 'b')),
  constraint wedding_payments_ok check (
    char_length(id) between 1 and 42
    and char_length(name) <= 20
    and (amount is null) = (id = 'r:' || item_id)
    and (amount is null or amount between 1 and 1000000000)
    and (due_on is null or due_on between '2000-01-01' and '2100-12-31')
    and (pay_kind is null or pay_kind in ('card', 'transfer', 'cash'))
    and installment_months between 1 and 60
    and (installment_months = 1 or coalesce(pay_kind, '') = 'card')
    and rev between 1 and 1000000000
  ),
  constraint wedding_payments_paid_ok check (
    case when paid_on is null then paid_amount is null and paid_by is null and spending_id is null
    else paid_on between '2000-01-01' and '2100-12-31'
      and coalesce(paid_amount between 1 and 1000000000, false)
      and coalesce(paid_by in ('a', 'b', 'joint'), false)
      and pay_kind is not null
    end
  )
);
comment on table public.wedding_payments is '결혼 준비 항목을 나눠 내는 한 번 — 낼 날·낸 날·방법. 카드로 낸 것은 그 카드값에만 들고 생활비·예산·정산에는 들지 않는다 (migrations/031)';
create index if not exists wedding_payments_item on public.wedding_payments (item_id);
-- 지출 하나는 결제 하나에만 옮긴다
create unique index if not exists wedding_payments_spending on public.wedding_payments (spending_id) where spending_id is not null;

-- ---------- 할 일 ----------
create table if not exists public.wedding_todos (
  id text primary key,
  title text not null,
  owner text not null default 'joint',
  due_on date,
  done_on date,
  done_by text,
  sort int not null default 0,
  rev integer not null default 1,
  created_at timestamptz not null default now(),
  created_by text check (created_by in ('a', 'b')),
  updated_at timestamptz not null default now(),
  updated_by text check (updated_by in ('a', 'b')),
  constraint wedding_todos_ok check (
    char_length(id) between 1 and 40
    and char_length(btrim(title)) between 1 and 60
    and owner in ('joint', 'a', 'b')
    and (due_on is null or due_on between '2000-01-01' and '2100-12-31')
    and (done_on is null) = (done_by is null)
    and (done_on is null or done_on between '2000-01-01' and '2100-12-31')
    and (done_by is null or done_by in ('a', 'b'))
    and rev between 1 and 1000000000
  )
);
comment on table public.wedding_todos is '결혼 준비 할 일 — 돈이 들지 않는 것 (migrations/031)';

-- ---------- 낸 돈 지우기 막기 ----------
-- 상대가 방금 낸 것으로 바꾼 결제를 옛 화면에서 항목째 지우지 않게 거절한다 (SQL Editor 는 막지 않는다)
create or replace function public.guard_paid() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and old.paid_on is not null then
    raise exception 'conflict: wedding payment % is already paid', old.id
      using errcode = 'OM409', hint = '낸 돈은 먼저 안 낸 것으로 되돌린 뒤 지울 수 있어요';
  end if;
  return old;
end $$;
revoke execute on function public.guard_paid() from public, anon, authenticated;
drop trigger if exists guard_paid on public.wedding_payments;
create trigger guard_paid before delete on public.wedding_payments for each row execute function public.guard_paid();

-- ---------- 접근·기록·실시간 (다른 데이터 표와 같다) ----------
do $$
declare t text;
begin
  foreach t in array array['wedding_items','wedding_payments','wedding_todos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "members only" on public.%I', t);
    execute format('create policy "members only" on public.%I for all to authenticated using ((select public.is_member())) with check ((select public.is_member()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate, trigger, references on public.%I from authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop trigger if exists stamp on public.%I', t);
    execute format('create trigger stamp before insert or update on public.%I for each row execute function public.stamp_row()', t);
    execute format('drop trigger if exists log_change on public.%I', t);
    execute format('create trigger log_change after insert or update or delete on public.%I for each row execute function public.log_change()', t);
    execute format('drop trigger if exists guard_bulk_delete on public.%I', t);
    execute format('create trigger guard_bulk_delete after delete on public.%I referencing old table as old_rows for each statement execute function public.guard_bulk()', t);
    execute format('drop trigger if exists guard_bulk_update on public.%I', t);
    execute format('create trigger guard_bulk_update after update on public.%I referencing new table as new_rows for each statement execute function public.guard_bulk()', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ---------- apply_batch: 쓸 수 있는 표에 wedding_* (014 의 함수와 같고 표 목록만 다르다) ----------
create or replace function public.apply_batch(ops jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  -- 019 에서 nudges, 030 에서 month_inflows, 031 에서 wedding_* 를 더했다
  writable constant text[] := array['settings','accounts','plan_items','months','month_items','checks','categories','spendings','events','nudges','month_inflows','wedding_items','wedding_payments','wedding_todos'];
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

-- ---------- 설정: 보이기·결혼식 날·모아 둔 돈 ----------
-- 웹은 wedding_on 칸이 있는지로 이 파일이 실행됐는지 안다. 표가 모두 생긴 뒤인 맨 끝에 둔다.
alter table public.settings add column if not exists wedding_date date;
alter table public.settings add column if not exists wedding_saved bigint;
alter table public.settings add column if not exists wedding_on boolean not null default false;
alter table public.settings drop constraint if exists settings_wedding_ok;
alter table public.settings add constraint settings_wedding_ok check (
  (wedding_date is null or wedding_date between '2000-01-01' and '2100-12-31')
  and (wedding_saved is null or wedding_saved between 0 and 1000000000)
);
comment on column public.settings.wedding_on is '결혼 준비 보이기. 꺼도 적은 것은 남는다 (migrations/031)';

-- 새 표와 칸을 API 가 바로 알게 한다
notify pgrst, 'reload schema';
