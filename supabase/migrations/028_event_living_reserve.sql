-- 일정 시작일이 속한 공동 생활비 기간에 남겨 두는 금액.
alter table public.events
  add column if not exists living_reserve bigint
  constraint events_living_reserve_range check (living_reserve between 1 and 10000000000);

comment on column public.events.living_reserve is '단발 공동 일정에 생활비에서 명시적으로 남겨 둔 금액';

alter table public.spendings add column if not exists event_id text;

-- 삭제 실행취소는 같은 ID로 일정을 복원한다. 연결은 지출에 남기고, 없는 일정은 계산에서 제외한다.
comment on column public.spendings.event_id is '선택한 공동 일정 ID. 일정 삭제 후 실행취소할 수 있도록 ID를 보존하며, 존재하는 일정만 예약 계산에 사용한다';
