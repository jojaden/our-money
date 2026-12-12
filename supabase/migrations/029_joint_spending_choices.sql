alter table public.months
  add column if not exists favorite_a text,
  add column if not exists favorite_b text;

-- 원거래가 삭제되어도 선택 ID는 보존한다. 거래가 복원될 때 다시 표시한다.
comment on column public.months.favorite_a is 'A가 이 가계부 달에 고른 공동 지출 원거래 ID';
comment on column public.months.favorite_b is 'B가 이 가계부 달에 고른 공동 지출 원거래 ID';
