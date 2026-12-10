-- 027 두 번째 나가는 곳 — 비율로 나누는 공동 항목에서 A 몫과 B 몫이 서로 다른 카드·통장에서 나가게 한다.
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전하다.
-- 웹 앱을 배포하기 전에 먼저 실행한다(021~026 을 아직 안 했으면 그 순서대로). 실행 전에 B 몫을 A 몫과 다른 곳으로 정해 저장하면 칸이 없어 저장이 거절된다 — 같은 곳이면 이 칸을 보내지 않아 상관없다.

-- 지금까지 항목의 나가는 곳(method · card_id · account_id)은 하나였고 공동 항목의 두 몫이 모두 거기로 갔다.
-- method_b 를 정하면 위 값은 A 몫, 아래 값은 B 몫의 나가는 곳이다. 비우면(null) 예전처럼 하나로 두 몫 모두 — 기존 줄은 채우지 않는다.
-- 직접 나눈 두 줄(pair_id)은 줄마다 나가는 곳이 따로 있고, 누가 낼지(funded_by)를 정했거나 개인 항목이면 한 사람만 내니 쓰지 않는다.
alter table public.plan_items add column if not exists method_b text;
alter table public.plan_items add column if not exists card_id_b text;
alter table public.plan_items add column if not exists account_id_b text;
alter table public.month_items add column if not exists method_b text;
alter table public.month_items add column if not exists card_id_b text;
alter table public.month_items add column if not exists account_id_b text;

-- 카드·통장을 지우면 비운다 (account_id · card_id 와 같다)
alter table public.plan_items drop constraint if exists plan_items_card_b_fk;
alter table public.plan_items add constraint plan_items_card_b_fk foreign key (card_id_b) references public.accounts(id) on delete set null;
alter table public.plan_items drop constraint if exists plan_items_account_b_fk;
alter table public.plan_items add constraint plan_items_account_b_fk foreign key (account_id_b) references public.accounts(id) on delete set null;
alter table public.month_items drop constraint if exists month_items_card_b_fk;
alter table public.month_items add constraint month_items_card_b_fk foreign key (card_id_b) references public.accounts(id) on delete set null;
alter table public.month_items drop constraint if exists month_items_account_b_fk;
alter table public.month_items add constraint month_items_account_b_fk foreign key (account_id_b) references public.accounts(id) on delete set null;

alter table public.plan_items drop constraint if exists plan_items_second_source_check;
alter table public.plan_items add constraint plan_items_second_source_check check (
  (method_b is null and card_id_b is null and account_id_b is null)
  or (method_b is not null and method_b in ('card_auto', 'account_auto', 'manual', 'cash') and payer = 'joint' and pair_id is null and funded_by is null)
);
alter table public.month_items drop constraint if exists month_items_second_source_check;
alter table public.month_items add constraint month_items_second_source_check check (
  (method_b is null and card_id_b is null and account_id_b is null)
  or (method_b is not null and method_b in ('card_auto', 'account_auto', 'manual', 'cash') and payer = 'joint' and pair_id is null and funded_by is null)
);

-- 카드·통장을 지울 때 항목을 찾는 인덱스 (account_id 쪽과 같은 까닭)
create index if not exists month_items_card_b on public.month_items (card_id_b) where card_id_b is not null;
create index if not exists month_items_account_b on public.month_items (account_id_b) where account_id_b is not null;

comment on column public.plan_items.method_b is 'B 몫의 나가는 방식 — 비율로 나누는 공동 항목에서 B 몫만 따로 정할 때 (비우면 method 하나로 두 몫) (migrations/027)';
comment on column public.month_items.method_b is 'B 몫의 나가는 방식 — 비율로 나누는 공동 항목에서 B 몫만 따로 정할 때 (비우면 method 하나로 두 몫) (migrations/027)';
