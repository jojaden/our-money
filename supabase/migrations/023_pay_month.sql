-- 023 월급 달 · 카드 이용기간 — 월급마다 그 월급으로 낼 카드값·고정비·용돈을 잇는다.
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전하다.
-- 웹 앱을 배포하기 전에 먼저 실행한다. 칸을 비워 두면 지금 계산 그대로다(설정에서 고르기 전까지 바뀌는 것 없음).

-- 사람마다: 월급이 다음 달 플랜에 드는가. true 면 25일 월급이 다음 달 카드값·고정비를 낸다(12월 플랜 ← 11/25),
-- false 면 받은 달(12월 플랜 ← 12/5). 정하면 용돈도 월급날부터 다음 월급 전날까지 센다.
-- 비우면(null) 예전대로 공동 기간 안의 월급날.
alter table public.settings
  add column if not exists payday_next_a boolean,
  add column if not exists payday_next_b boolean;

comment on column public.settings.payday_next_a is 'A 의 월급이 다음 달 플랜에 드는가 (비우면 공동 기간 안의 월급날) (migrations/023)';
comment on column public.settings.payday_next_b is 'B 의 월급이 다음 달 플랜에 드는가 (비우면 공동 기간 안의 월급날) (migrations/023)';

-- 카드마다: 이용기간 시작일. 18 이면 18일 ~ 다음 달 17일 사용분을 그 뒤 첫 결제일(pay_day)에 낸다.
-- 1~28: 29~31일은 달마다 없는 날이 있어 기간의 시작으로 쓸 수 없다(cycle_start 와 같은 범위). 비우면 지난 공동 달 사용분.
alter table public.accounts
  add column if not exists usage_start int check (usage_start between 1 and 28);

comment on column public.accounts.usage_start is '카드 이용기간 시작일 — 18 이면 18일~다음 달 17일 사용분 (비우면 지난 공동 달) (migrations/023)';
