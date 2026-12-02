-- 024 통장 계좌번호 — 통장을 넣거나 고칠 때 계좌번호를 적어 둘 수 있다(선택).
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전하다.
-- 웹 앱을 배포하기 전에 먼저 실행한다. 실행 전에는 앱이 계좌번호 칸을 보여 주지 않는다(받아 온 통장에 칸이 없으면 숨김).

-- 통장만, 숫자·하이픈·빈칸 30자까지 (적힌 그대로 보여 준다). 비우면 null. 앱은 돈을 옮기지 않고 보여 주기만 한다.
alter table public.accounts add column if not exists account_no text;

alter table public.accounts drop constraint if exists accounts_account_no_check;
alter table public.accounts add constraint accounts_account_no_check
  check (account_no is null or (kind = 'bank' and account_no ~ '^[0-9][0-9 -]{0,28}[0-9]$'));

comment on column public.accounts.account_no is '통장 계좌번호 (선택, 숫자·하이픈·빈칸 30자까지, 통장만) (migrations/024)';
