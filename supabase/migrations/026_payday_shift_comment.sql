-- 026 월급날 당기기 설명 바꿈 — payday_holiday_a/b 를 끄면 공휴일뿐 아니라 주말도 당기지 않고 정한 날짜 그대로 들어온다고 본다.
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전하다.
-- 동작은 앱 코드(웹 calc.ts paydayDate, core Calc.kt)가 정하므로 이 파일은 컬럼 설명만 바꾼다 — 실행하지 않아도 앱은 똑같이 동작한다.
-- (018 의 설명 "끄면 주말만 앞 금요일"은 더는 맞지 않는다.)

comment on column public.settings.payday_holiday_a is 'A 의 월급날이 쉬는 날(주말·공휴일)이면 앞 영업일에 들어오는가, 끄면 정한 날짜 그대로 (migrations/018, 026)';
comment on column public.settings.payday_holiday_b is 'B 의 월급날이 쉬는 날(주말·공휴일)이면 앞 영업일에 들어오는가, 끄면 정한 날짜 그대로 (migrations/018, 026)';
