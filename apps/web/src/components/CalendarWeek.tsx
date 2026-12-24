"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import type { CalEvent, Spending } from "@/lib/types";
import { addDays, marksIn, spentByDay, weekOf, type Mark } from "@/lib/calendar";
import { dateWithDay } from "@/lib/format";
import { weekTitle } from "@/lib/homeDay";
import { useData } from "@/lib/store";
import { useSpendingsFrom } from "@/lib/useSpendingsFrom";
import { CalendarCard } from "./CalendarCard";
import { DayAgenda, MonthEvents } from "./DayAgenda";
import type { HoldActions } from "./holdActions";
import { IconButton } from "./ds/Button";
import { Money } from "./ui";

/** 주간 보기 — 한 주의 쓴 돈과 날짜 띠, 그 아래 고른 날의 내역과 그 주에 남은 일정 */
export function CalendarWeek({ detail, onOpenEvent, onOpenSpending, hold }: { /** 고른 날의 내역을 띠 아래에 (넓은 화면은 오른쪽 칸이 맡는다) */ detail: boolean; onOpenEvent: (event?: CalEvent) => void; onOpenSpending: (spending: Spending) => void; hold: HoldActions }) {
  const { data, today, calDay: day, setCalDay } = useData();
  const { from, to } = weekOf(day);
  const cells = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const marks = marksIn(data, from, to);
  const spent = spentByDay(data, from, to);
  const spending = useSpendingsFrom(from);
  const weekSpent = [...spent.values()].reduce((a, v) => a + v, 0);
  // 기간·반복 일정은 고른 날 뒤에 처음 나오는 날 한 번만. 고른 날의 내역에 이미 보이는 일정은 뺀다
  const seen = new Set((marks.get(day) ?? []).map((m) => m.event?.id));
  const later: Mark[] = [];
  for (const d of cells.filter((c) => c > day))
    for (const m of marks.get(d) ?? [])
      if (m.event && !seen.has(m.event.id)) {
        seen.add(m.event.id);
        later.push(m);
      }
  const relative = weekTitle(day, today);
  return (
    <div className="cal-weekly">
      <div className="cal-weekly-head" data-no-swipe="">
        <div>
          <h2>{relative} 쓴 돈</h2>
          {spending.state === "loading" && <p className="cal-weekly-note" role="status">불러오는 중</p>}
          {spending.state === "failed" && <button type="button" className="cal-weekly-note" onClick={spending.retry}>쓴 돈 다시 불러오기</button>}
          {spending.state === "ready" && <Money value={weekSpent} className="cal-weekly-sum" />}
        </div>
        <IconButton icon={ChevronLeft} label="이전 주" onClick={() => setCalDay((now) => addDays(now, -7), -1)} />
        <IconButton icon={ChevronRight} label="다음 주" onClick={() => setCalDay((now) => addDays(now, 7), 1)} />
      </div>
      <section aria-label={`${relative} 달력`}>
        <CalendarCard strip={spending.state === "ready" ? "ready" : "waiting"} month={day.slice(0, 7)} cells={cells} marks={marks} spent={spent} day={day} today={today} layer="all" onPick={(d) => setCalDay(d, 0)} />
      </section>
      {detail && <DayDetail day={day} marks={marks.get(day) ?? []} spending={spending} onOpenEvent={onOpenEvent} onOpenSpending={onOpenSpending} hold={hold} />}
      {later.length > 0 && (
        <section className="cal-later" data-no-swipe="" aria-labelledby="cal-later-h">
          <h2 id="cal-later-h">이 주의 다음 일정</h2>
          <MonthEvents marks={later} onOpenEvent={onOpenEvent} />
        </section>
      )}
    </div>
  );
}

/** 본문에 펼친 하루 — 날짜 창과 같은 내역에 날짜와 그날 쓴 돈을 제목으로 단다 */
export function DayDetail({ day, pane, ...rest }: Omit<Parameters<typeof DayAgenda>[0], "inline"> & { /** 넓은 화면의 오른쪽 칸 — 추가 버튼이 칸 아래에 따로 있다 */ pane?: boolean }) {
  const { data, today } = useData();
  const total = data.spendings.reduce((a, x) => (x.date === day ? a + x.amount : a), 0);
  return (
    <section className="cal-detail" data-no-swipe="" aria-labelledby="cal-detail-h">
      <div className="cal-detail-head" aria-live={pane ? "polite" : undefined}>
        <h2 id="cal-detail-h">{day === today && "오늘 "}<span className={day === today ? "sub" : undefined}>{dateWithDay(day)}</span></h2>
        {total > 0 && <p>쓴 돈 <Money value={total} /></p>}
      </div>
      <DayAgenda inline={pane ? "pane" : "body"} day={day} {...rest} />
    </section>
  );
}
