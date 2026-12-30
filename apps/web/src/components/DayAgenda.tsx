"use client";

import Link from "next/link";
import { taskHref } from "@/lib/check";
import { CalendarPlus } from "lucide-react";
import { Icon } from "@/components/ds/Icon";
import type { CalEvent, Spending } from "@/lib/types";
import { HoldMenu } from "@/components/HoldMenu";
import { type HoldActions } from "@/components/holdActions";
import { type SpentState } from "@/lib/useSpendingsFrom";
import { useData } from "@/lib/store";
import { actualAmount, findCheck, monthOf, nameOf } from "@/lib/calc";
import { ddayText, eventTodo, type Mark } from "@/lib/calendar";
import { dayLabel, monthLabel, parseYmd, shortDate } from "@/lib/format";
import { CategoryIcon, Money } from "@/components/ui";
import { Checkbox } from "@/components/ds/Checkbox";
import { Morph } from "@/components/Morph";
import { spendingVisual } from "@/lib/categories";
import { holidayName, specialDayName } from "@/lib/holidays";
import { Button } from "@/components/ds/Button";
import { Tag } from "@/components/ds/Tag";
import { ListRow } from "@/components/ds/ListRow";
import { payerName, RangeMoney } from "@/components/wedding/parts";
import { showWedding } from "@/lib/weddingView";

const ORDER: Record<Mark["kind"], number> = { event: 0, payday: 1, card: 2, item: 3, wedding: 4 };
const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

/** 날짜 패널 제목: "11월 21일 토요일" */
export function dayTitle(day: string): string {
  const d = parseYmd(day);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAY[d.getDay()]}요일`;
}

/** 그날 나갈 돈(이체·납부·카드값) — 앞 동그라미로 끝내고, 나머지를 누르면 체크 화면으로 */
function CheckMark({ m, hold }: { m: Mark; hold: HoldActions }) {
  const { data, toggleCheck, togglePaid } = useData();
  const s = data.settings;
  const st = (() => {
    if (m.item) {
      const i = m.item;
      return { key: i.id, month: i.month, done: i.paid, by: i.paid_by, amount: actualAmount(i), sub: "이체·납부", toggle: () => void togglePaid(i) };
    }
    const { id, month } = m.bill!;
    const c = findCheck(data.checks, id);
    return { key: id, month, done: Boolean(c), by: c?.done_by ?? null, amount: m.amount, sub: "카드값", toggle: () => void toggleCheck({ id, month, kind: "card", amount: m.amount ?? 0 }, !c) };
  })();
  return (
    <HoldMenu label={`${m.title} 메뉴`} actions={hold.forCheck(st.key, st.done, st.toggle, st.month, m.item)}>
      <ListRow
        className={`cal-mark ${st.done ? "done" : ""}`}
        lead={<Checkbox on={st.done} onToggle={st.toggle} label={`${m.title} 완료`} />}
        trail={<div className="r">{st.amount ? <Money value={-st.amount} /> : null}</div>}
      >
        <Link href={taskHref(st.key)} className="row-open" data-check-month={st.month}>
          <div className="t">{m.title}</div>
          <div className="s">
            {st.sub}
            {st.done ? ` · ${st.by ? `${nameOf(s, st.by)} ` : ""}완료` : ""}
          </div>
        </Link>
      </ListRow>
    </HoldMenu>
  );
}

/** "오후 3:30" — 시간 칸에 들어가게 짧게 */
function clock(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${h < 12 ? "오전" : "오후"} ${h % 12 || 12}:${String(m).padStart(2, "0")}`;
}

/** 고른 날이 오늘에서 얼마나 떨어졌나: 오늘·내일·어제·3일 뒤·3일 전 */
function fromToday(day: string, today: string): string {
  const n = Math.round((parseYmd(day).getTime() - parseYmd(today).getTime()) / 86_400_000);
  if (n === 0) return "오늘";
  if (n === 1) return "내일";
  if (n === -1) return "어제";
  return n > 0 ? `${n}일 뒤` : `${-n}일 전`;
}

/**
 * 일정 한 줄 (애플 캘린더 목록처럼): 왼쪽 시간 칸 → 누구 일정(owner) 색 막대 → 제목·부가 정보 → 금액·D-day.
 * 막대 색은 달력 칸과 같은 뜻(공동·현빈·예진)이고, 개인 일정은 부가 정보에 "현빈 일정"으로 글로도 적는다.
 * 할 일이면 맨 끝 동그라미로 끝낸다. 줄을 누르면 고치기.
 */
function EventRow({ m, onOpen }: { m: Mark; onOpen: () => void }) {
  const { data, today, toggleCheck } = useData();
  const s = data.settings;
  const e = m.event!;
  const o = m.occ!;
  const todo = e.todo ? eventTodo(data, o) : null;
  const done = Boolean(todo?.check);
  const ranged = o.start !== o.end;
  // 기간 일정은 시작 시각을 첫날에, 끝 시각을 끝 날에만 붙인다
  const from = e.start_time && (!ranged || m.date === o.start) ? clock(e.start_time) : "";
  const to = e.end_time && (!ranged || m.date === o.end) ? clock(e.end_time) : "";
  const meta = [
    ranged ? `${shortDate(o.start)}~${shortDate(o.end)}` : "",
    e.owner !== "joint" ? `${nameOf(s, e.owner)} 일정` : "",
    todo ? (done ? `${todo.check!.done_by ? `${nameOf(s, todo.check!.done_by)} ` : ""}완료` : "할 일") : "",
    e.note,
  ].filter(Boolean).join(" · ");
  return (
    <div className={`ev-row ${e.owner} ${done ? "done" : ""}`}>
      <button type="button" className="ev-open" onClick={onOpen}>
        <span className="ev-time">
          {from || to ? (
            <>
              {from && <b>{from}</b>}
              {to && <span>{from ? to : `${to}까지`}</span>}
            </>
          ) : (
            <b>하루 종일</b>
          )}
        </span>
        <span className="ev-bar" aria-hidden="true" />
        <span className="ev-body">
          <span className="t">{m.title}</span>
          {meta && <span className="s">{meta}</span>}
        </span>
        {(m.amount || (e.dday && !done)) && (
          <span className="ev-side">
            {m.amount ? <Money value={m.amount} /> : null}
            {e.dday && !done && <Tag>{ddayText(o, today)}</Tag>}
          </span>
        )}
      </button>
      {todo && (
        <Checkbox
          on={done}
          onToggle={() => void toggleCheck({ id: todo.id, month: todo.month, kind: "event", amount: e.amount ?? 0 }, !done)}
          label={`${m.title} 완료`}
        />
      )}
    </div>
  );
}

/** 요약 창의 이번 달 일정 — 날짜별로 묶고, 줄을 누르면 고친다 */
export function MonthEvents({ marks, onOpenEvent }: { marks: Mark[]; onOpenEvent: (event: CalEvent) => void }) {
  const { today } = useData();
  const days = new Map<string, Mark[]>();
  for (const m of marks) days.set(m.date, [...(days.get(m.date) ?? []), m]);
  return [...days.entries()].map(([date, ms]) => (
    <div className="daygroup" key={date}>
      <div className="dayhead">
        <span>{dayLabel(date, today)}</span>
      </div>
      <div className="rows">
        {ms.map((m) => (
          <EventRow key={m.event!.id} m={m} onOpen={() => onOpenEvent(m.event!)} />
        ))}
      </div>
    </div>
  ));
}

/** 날짜 패널: 얼마나 떨어진 날인지, 그 아래 일정 → 들어올 돈 → 나갈 돈 → 쓴 돈을 묶어서 보여 준다. */
export function DayAgenda({ inline, day, spending, marks, onOpenEvent, onOpenSpending, hold }: { /** 본문에 펼칠 때 — 날짜와 그날 합계는 바깥 제목이 보인다. pane 은 바로 아래에 추가 버튼이 있는 오른쪽 칸 */ inline?: "body" | "pane"; day: string; spending: SpentState; marks: Mark[]; onOpenEvent: (event?: CalEvent) => void; onOpenSpending: (spending: Spending) => void; hold: HoldActions }) {
  const { data, today } = useData();
  const s = data.settings;
  // 하루 종일(시각 없음)이 먼저, 그다음 시작 시각 순
  const events = marks.filter((m) => m.event).sort((a, b) => (a.event!.start_time ?? "").localeCompare(b.event!.start_time ?? ""));
  const incoming = marks.filter((m) => m.kind === "payday");
  const outgoing = marks.filter((m) => m.kind === "card" || m.kind === "item").sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
  const wedding = marks.filter((m) => m.kind === "wedding");
  const daySpendings = data.spendings.filter((x) => x.date === day).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const spentTotal = daySpendings.reduce((a, x) => a + x.amount, 0);
  const book = monthOf(day, s.cycle_start);
  const counts = [events.length ? `일정 ${events.length}개` : "", daySpendings.length ? `지출 ${daySpendings.length}건` : ""];
  const lead = [inline ? "" : fromToday(day, today), holidayName(day) ?? specialDayName(day) ?? "", ...(inline ? [] : counts), book !== day.slice(0, 7) ? `${monthLabel(book)} 가계부` : ""].filter(Boolean).join(" · ");
  return (
    <Morph className="cal-agenda" track=":scope > *, .rows > *, .ev-list > *">
      {events.length === 0 && incoming.length === 0 && outgoing.length === 0 && wedding.length === 0 && daySpendings.length === 0 && spending.state === "ready" ? (
        <div className="cal-empty" key={day}>
          <span className="cal-empty-icon" aria-hidden="true"><Icon icon={CalendarPlus} /></span>
          <p className="t">비어 있는 날이에요</p>
          <p className="s">약속이나 할 일을 남겨 두면 달력에 바로 보여요.</p>
          {inline !== "pane" && (
            <Button variant="tinted" size="sm" onClick={() => onOpenEvent()}>
              일정 추가
            </Button>
          )}
        </div>
      ) : (
        <div className="cal-day-body" key={day}>
          {lead && <p className="cal-rel">{lead}</p>}
          {events.length > 0 && (
            <section className="cal-sec" aria-labelledby="cal-ev-h">
              <div className="group-head">
                <h3 id="cal-ev-h">일정</h3>
              </div>
              <div className="ev-list">
                {/* 꾹 누르면 종류에 맞는 메뉴 (짧게 누르면 지금처럼 고치기) */}
                {events.map((m) => (
                  <HoldMenu key={m.event!.id} label={`${m.title} 메뉴`} actions={hold.forEvent(m.occ!)}>
                    <EventRow m={m} onOpen={() => onOpenEvent(m.event)} />
                  </HoldMenu>
                ))}
              </div>
            </section>
          )}
          {incoming.length > 0 && (
            <section className="cal-sec" aria-labelledby="cal-in-h">
              <div className="group-head">
                <h3 id="cal-in-h">들어올 돈</h3>
              </div>
              <div className="rows cal-money">
                {incoming.map((m, i) => (
                  <HoldMenu key={`${m.kind}${i}`} label={`${m.title} 메뉴`} actions={hold.forPayday(m.month)}>
                  <ListRow
                    href={m.owner && m.owner !== "joint" ? `/check/?who=${m.owner}` : "/check/"}
                    data-check-month={m.month}
                    className="cal-mark"
                    lead={<span className="mark-lead" aria-hidden="true"><i className={`mark-dot k-${m.kind} ${m.owner ?? ""}`} /></span>}
                    trail={<div className="r">{m.amount ? <Money value={m.amount} sign className="in" /> : null}</div>}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="t">{m.title}</div>
                      <div className="s">{m.nominal ? `${Number(m.nominal.slice(8))}일이 ${WEEKDAY[parseYmd(m.nominal).getDay()]}요일이라 앞 평일에 들어와요` : "나눌 돈은 체크에서"}</div>
                    </div>
                  </ListRow>
                  </HoldMenu>
                ))}
              </div>
            </section>
          )}
          {outgoing.length > 0 && (
            <section className="cal-sec" aria-labelledby="cal-out-h">
              <div className="group-head">
                <h3 id="cal-out-h">나갈 돈</h3>
              </div>
              <div className="rows cal-money">
                {outgoing.map((m, i) => <CheckMark key={`${m.kind}${i}`} m={m} hold={hold} />)}
              </div>
            </section>
          )}
          {wedding.length > 0 && (
            <section className="cal-sec" aria-labelledby="cal-wed-h">
              <div className="group-head">
                <h3 id="cal-wed-h">결혼 준비</h3>
              </div>
              <div className="rows cal-money">
                {wedding.map(({ wedding: w }) => (
                  <ListRow
                    key={w!.key}
                    href="/check/"
                    onClick={() => showWedding(true)}
                    className="cal-mark"
                    lead={<span className="mark-lead" aria-hidden="true"><i className={`mark-dot k-${w!.amount ? "item" : "event"} ${w!.owner}`} /></span>}
                    trail={<div className="r">{w!.amount && <RangeMoney value={w!.amount} />}</div>}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="t">{w!.title}</div>
                      <div className="s">{w!.amount ? "낼 돈" : `할 일 · ${payerName(data, w!.owner)}`}</div>
                    </div>
                  </ListRow>
                ))}
              </div>
            </section>
          )}
          {spending.state === "loading" && <p className="cal-rel" role="status">쓴 돈을 불러오고 있어요</p>}
          {spending.state === "failed" && <Button variant="tinted" size="sm" onClick={spending.retry}>쓴 돈 다시 불러오기</Button>}
          {daySpendings.length > 0 && (
            <section className="cal-sec" aria-labelledby="cal-spent-h">
              <div className="group-head">
                <h3 id="cal-spent-h">{inline ? `지출 ${daySpendings.length}건` : "쓴 돈"}</h3>
                {!inline && <span className="aside"><Money value={spentTotal} /></span>}
              </div>
              <div className="rows">
                {daySpendings.map((x) => (
                  <HoldMenu key={x.id} label={`${x.memo || "지출"} 메뉴`} actions={hold.forSpending(x)}>
                  <ListRow
                    onClick={() => onOpenSpending(x)}
                    lead={<CategoryIcon visual={spendingVisual(data, x)} />}
                    trail={
                      <div className="r">
                        <Money value={-x.amount} />
                      </div>
                    }
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="t">{x.memo || "지출"}</div>
                      <div className="s">{x.owner === "joint" ? "공동" : `${nameOf(s, x.owner)} 용돈`}</div>
                    </div>
                  </ListRow>
                  </HoldMenu>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </Morph>
  );
}

