-- 022 남는 돈 비율 — 공동비용을 '월급에서 개인 고정비·저축을 뺀 남는 돈' 비율로 나누는 분담 방식을 더한다.
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전하다.
-- 웹 앱을 배포하기 전에 먼저 실행한다(021 을 아직 안 했으면 021 → 022 순서). 실행 전에 '남는 돈'을 고르면 저장이 거절된다.

-- 비율은 저장하지 않는다: 그달 플랜 항목에서 앱이 매번 계산한다(apps/web/src/lib/calc.ts ratioA, core Calc.kt 와 같음).
-- split_mode 의 CHECK 만 넓힌다. 이름이 환경마다 다를 수 있어 split_mode 를 검사하는 CHECK 를 찾아 지운 뒤 다시 만든다.
do $$
declare c text;
begin
  for c in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.settings'::regclass and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%split_mode%'
  loop
    execute format('alter table public.settings drop constraint %I', c);
  end loop;
end $$;

alter table public.settings
  add constraint settings_split_mode_check check (split_mode in ('fixed', 'income', 'residual'));

comment on column public.settings.split_mode is 'fixed: 정한 비율(ratio_a) / income: 그달 월급 비율 / residual: 그달 월급에서 개인 고정비·저축을 뺀 남는 돈 비율 (migrations/022)';
