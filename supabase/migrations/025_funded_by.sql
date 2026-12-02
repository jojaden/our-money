-- 025 누가 낼지 — 고정비·생활비·저축마다 누구 월급에서 낼지 정한다 (비율로 쪼개 서로 돈이 오가지 않게).
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전하다.
-- 웹 앱을 배포하기 전에 먼저 실행한다(021~024 를 아직 안 했으면 그 순서대로). 실행 전에는 앱이 '누가 낼지'를 고르게 하지 않는다.

-- payer 는 '누구 것'(공동·A·B), funded_by 는 '누구 월급에서 내는가'(A·B). 비우면 payer 그대로:
-- 공동 항목은 비율로 나누고(앱이 몫을 1천·5천 원 단위로 끊는다), 개인 항목은 그 사람이 낸다.
-- 정하면 그 사람이 다 낸다 — 공동 월세를 A 가, A 의 휴대폰 요금을 B 가 낼 수도 있다.
-- 나눠 낸 두 줄(pair_id)은 줄마다 이미 사람이 정해져 있어 쓰지 않는다.
alter table public.plan_items add column if not exists funded_by text;
alter table public.month_items add column if not exists funded_by text;

alter table public.plan_items drop constraint if exists plan_items_funded_by_check;
alter table public.plan_items add constraint plan_items_funded_by_check check (funded_by is null or (funded_by in ('a', 'b') and pair_id is null));
alter table public.month_items drop constraint if exists month_items_funded_by_check;
alter table public.month_items add constraint month_items_funded_by_check check (funded_by is null or (funded_by in ('a', 'b') and pair_id is null));

comment on column public.plan_items.funded_by is '누구 월급에서 내는가 (a·b, 비우면 payer — 공동이면 비율로) (migrations/025)';
comment on column public.month_items.funded_by is '누구 월급에서 내는가 (a·b, 비우면 payer — 공동이면 비율로) (migrations/025)';
