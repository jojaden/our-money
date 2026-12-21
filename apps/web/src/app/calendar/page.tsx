"use client";

import Link from "next/link";
import { Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, CalendarPlus, ChevronDown, ChevronLeft, Layers, ListChecks, X } from "lucide-react";
import { Icon } from "@/components/ds/Icon";
import type { CalEvent, Spending } from "@/lib/types";
import { HoldMenu } from "@/components/HoldMenu";
import { useHoldActions, type HoldActions } from "@/components/holdActions";
import { useData } from "@/lib/store";
import { actualAmount, findCheck, nameOf } from "@/lib/calc";
import { ddayText, eventTodo, marksIn, monthGrid, nextOccurrence, rangeDays, rangeOf, rangeText, spentByDay, type Mark, type Range } from "@/lib/calendar";
import { leaveSummary, resetSummary } from "@/lib/summaryNav";
import { dateWithDay, dayLabel, monthLabel, numKo, parseYmd, shortDate } from "@/lib/format";
import { MonthHeader } from "@/components/MonthHeader";
import { CategoryIcon, Money } from "@/components/ui";
import { afterSheet } from "@/components/ds/Layer";
import { Sheet } from "@/components/ds/Sheet";
import { Segmented } from "@/components/ds/Segmented";
import { Checkbox } from "@/components/ds/Checkbox";
import { EventSheet, quickEvent } from "@/components/EventSheet";
import type { QuickDraft } from "@/components/QuickAdd";
import { MonthTodo } from "@/components/MonthTodo";
import { CalendarCard } from "@/components/CalendarCard";
import { CAL_LAYER_NAME, CAL_LAYER_NEXT, setCalLayer, useCalLayer } from "@/lib/calendarLayer";
import { useCalendarStage } from "@/components/calendarStage";
import { Morph, slideIn } from "@/components/Morph";
import { PeriodSummary } from "@/components/PeriodSummary";
import { SpendingDays } from "@/components/SpendingDays";
import { ZoomPop } from "@/components/ZoomPop";
import { usePrimaryAction, useSheets } from "@/components/Shell";
import { spendingVisual } from "@/lib/categories";

const noopSubscribe = () => () => {};
const barSummarySlot = () => document.getElementById("bar-summary");
import { holidayName, specialDayName } from "@/lib/holidays";
import { useFirstHint } from "@/components/hints";
import { Button, IconButton } from "@/components/ds/Button";
import { Tag } from "@/components/ds/Tag";
import { Card } from "@/components/ds/Card";
import { ListRow } from "@/components/ds/ListRow";

const ORDER: Record<Mark["kind"], number> = { event: 0, payday: 1, card: 2, item: 3 };
const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

/** 날짜 패널 제목: "11월 21일 토요일" */
function dayTitle(day: string): string {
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
      return { done: i.paid, by: i.paid_by, amount: actualAmount(i), sub: "이체·납부", toggle: () => void togglePaid(i) };
    }
    const { id, month } = m.bill!;
    const c = findCheck(data.checks, id);
    return { done: Boolean(c), by: c?.done_by ?? null, amount: m.amount, sub: "카드값", toggle: () => void toggleCheck({ id, month, kind: "card", amount: m.amount ?? 0 }, !c) };
  })();
  return (
    <HoldMenu label={`${m.title} 메뉴`} actions={hold.forCheck(st.done, st.toggle, m.item)}>
      <ListRow
        className={`cal-mark ${st.done ? "done" : ""}`}
        lead={<Checkbox on={st.done} onToggle={st.toggle} label={`${m.title} 완료`} />}
        trail={<div className="r">{st.amount ? <Money value={-st.amount} /> : null}</div>}
      >
        <Link href="/check" className="row-open">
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

export default function CalendarPage() {
  // 주소의 기간을 읽으려면 Suspense 가 있어야 정적 내보내기가 된다
  return (
    <Suspense fallback={null}>
      <Calendar />
    </Suspense>
  );
}

/**
 * 주소에 기간(?from=…&to=…)이 있으면 모아 보기, 없으면 달력.
 * 바뀔 때 들어가는 쪽은 오른쪽에서, 돌아오는 쪽은 왼쪽에서 밀려 들어온다(애플의 밀어 넣기). 뒤로가기는 브라우저 기록을 따른다.
 */
function Calendar() {
  const q = useSearchParams();
  const range = rangeOf(q.get("from"), q.get("to"));
  const mode = range ? "sum" : "cal";
  const prev = useRef(mode);
  useLayoutEffect(() => {
    if (prev.current === mode) return;
    prev.current = mode;
    window.scrollTo(0, 0);
    slideIn(document.querySelectorAll(".page-enter > *"), mode === "sum" ? 1 : -1);
  }, [mode]);
  return range ? <PeriodView range={range} /> : <CalendarMonth key={q.get("day")} initialDay={q.get("day")} />;
}

/** 모아 보기 — "‹ 달력"으로 돌아가고, 기간 제목을 누르면 달 고르기 시트의 "기간"이 열린다 */
function PeriodView({ range }: { range: Range }) {
  const { today } = useData();
  const router = useRouter();
  const { openMonths } = useSheets();
  const title = rangeText(range, Number(today.slice(0, 4)));
  return (
    <>
      <header className="page-head sum-head">
        <div style={{ minWidth: 0 }}>
          <button type="button" className="back-btn" onClick={() => leaveSummary(router)}>
            <Icon icon={ChevronLeft} />
            달력
          </button>
          <div className="title-row">
            <h1>
              <button type="button" className="range-btn" aria-haspopup="dialog" aria-label={`${title}, 기간 바꾸기`} onClick={() => openMonths({ range })}>
                {title}
              </button>
            </h1>
          </div>
          <p className="sub">모아 보기 · {rangeDays(range)}일</p>
        </div>
      </header>
      <PeriodSummary range={range} />
    </>
  );
}

/** 다른 달의 날짜를 눌렀을 때 새 달에서도 선택과 날짜 패널 열기를 이어 간다. */
let carried: { date: string; openDay: boolean } | null = null;
/** 날짜를 누를 때(이벤트 처리)만 부른다 */
function carry(next: typeof carried) {
  carried = next;
}

/** 월 달력은 화면을 꽉 채우고, 날짜 내역은 누를 때 아래 패널로, 이번 달 할 일·일정·D-day 는 달력 아래(내려서 본다)에 둔다. */
function CalendarMonth({ initialDay }: { initialDay: string | null }) {
  const { data, month, today, setMonth, upsert, toast } = useData();
  const router = useRouter();
  const { openSpending } = useSheets();
  const cells = monthGrid(month);
  const marks = marksIn(data, cells[0], cells[cells.length - 1]);
  const spent = spentByDay(data, cells[0], cells[cells.length - 1]);
  const inMonth = (d: string) => d.slice(0, 7) === month;
  const linked = initialDay && inMonth(initialDay) && cells.includes(initialDay) ? initialDay : null;
  const [picked, setPicked] = useState<string | null>(() => carried && inMonth(carried.date) ? carried.date : linked);
  const day = picked && inMonth(picked) ? picked : inMonth(today) ? today : `${month}-01`;
  // 날짜 패널(그날 내역)만 시트로 연다. 모아 보기는 달력 아래에 있다
  const [panelOpen, setPanelOpen] = useState(Boolean(carried?.openDay || linked));
  useFirstHint("hold", "일정·할 일 줄을 꾹 누르면 수정·복사·공유 메뉴가 나와요", panelOpen);
  const returnPanel = useRef(false);
  const [moreTab, setMoreTab] = useState<"month" | "dday">("month");
  const { more, page, hint, fresh, openMore } = useCalendarStage();
  const [sheet, setSheet] = useState<{ open: boolean; key: number; event?: CalEvent; date: string; draft?: QuickDraft; from?: CalEvent }>({ open: false, key: 0, date: day });
  // 달을 넘겨도 화면은 그대로라(Shell PageMotion) 고른 날·날짜 패널은 달이 바뀔 때 여기서 맞춘다 — 다른 달 날짜를 눌러 넘어왔으면(carried) 그 날
  const [shownMonth, setShownMonth] = useState(month);
  if (shownMonth !== month) {
    setShownMonth(month);
    const c = carried && carried.date.slice(0, 7) === month ? carried : null;
    setPicked(c ? c.date : null);
    setPanelOpen(Boolean(c?.openDay));
  }
  useEffect(() => {
    carried = null;
    resetSummary();
  }, [month]);
  // 볼 것이 없는 날은 고르기만 한다. 일정은 아래 "일정 추가"(고른 날짜)로 더한다
  const hasDay = (date: string) => Boolean((inMonth(date) ? marks : marksIn(data, date, date)).get(date)?.length) || data.spendings.some((x) => x.date === date);
  const pick = (date: string, openDay: boolean) => {
    const open = openDay && hasDay(date);
    if (inMonth(date)) {
      setPicked(date);
      if (open) setPanelOpen(true);
    } else {
      carry({ date, openDay: open });
      setMonth(date.slice(0, 7));
    }
  };
  const openEvent = (event?: CalEvent, date = day, draft?: QuickDraft) => setSheet((x) => ({ open: true, key: x.key + 1, event, date, draft }));
  // 패널이 쌓은 기록을 되돌린 뒤 편집·지출 시트를 연다. 뒤로가기가 페이지를 건너뛰지 않게 한다.
  const closeThen = (run: () => void) => {
    afterSheet(run);
    setPanelOpen(false);
  };
  const editEvent = (event?: CalEvent) => {
    returnPanel.current = true;
    closeThen(() => openEvent(event));
  };
  // 꾹 누르기의 복사: 같은 내용으로 새 일정 시트를 연다 (날짜만 바꿔 저장하면 하나 더 생긴다)
  const copyEvent = (from: CalEvent) => {
    returnPanel.current = true;
    closeThen(() => setSheet((x) => ({ open: true, key: x.key + 1, date: day, from })));
  };
  // 꾹 누르기 메뉴 — 날짜 패널 안에서는 패널을 닫고 간 뒤 돌아오고, 아래 모아 보기에서는 바로 간다
  const panelHold = useHoldActions({ go: (path) => closeThen(() => router.push(path)), edit: editEvent, copy: copyEvent, editSpending: (x) => closeThen(() => openSpending(x)) });
  const moreHold = useHoldActions({ go: (path) => router.push(path), edit: (e) => openEvent(e), copy: (from) => setSheet((x) => ({ open: true, key: x.key + 1, date: from.start_date, from })) });
  const closeEvent = (open: boolean) => {
    if (!open && returnPanel.current) {
      returnPanel.current = false;
      afterSheet(() => setPanelOpen(true));
    }
    setSheet((x) => ({ ...x, open }));
  };
  // 폰 첫 화면의 아래 막대: 펼쳐 쓰고 추가면 고른 날짜에 바로 일정, + ·자세히는 쓰던 것으로 일정 시트
  const dayText = `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일`;
  usePrimaryAction(`${dayText}에 일정 추가`, "event", (draft) => openEvent(undefined, day, draft), {
    hint: `${dayText}에 추가`,
    add: async (draft) => {
      if (await upsert("events", [quickEvent(draft, day)])) toast("일정을 만들었어요");
    },
  });
  const monthSpent = [...spent.entries()].filter(([d]) => inMonth(d)).reduce((a, [, v]) => a + v, 0);
  // 이번 달 일정: 기간·반복 일정은 이번 달 첫날 한 번만
  const monthMarks: Mark[] = [];
  const seenEvents = new Set<string>();
  for (const d of cells.filter(inMonth))
    for (const m of marks.get(d) ?? [])
      if (m.event && !seenEvents.has(m.event.id)) {
        seenEvents.add(m.event.id);
        monthMarks.push(m);
      }
  const monthEvents = monthMarks.length;
  const monthSpendings = data.spendings.filter((x) => inMonth(x.date)).sort((a, b) => b.date.localeCompare(a.date) || (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  // 요약 줄을 누르면 그 글자에서 가운데로 커지는 창 (닫히는 동안에도 내용은 그대로)
  const [pop, setPop] = useState(false);
  const [popKind, setPopKind] = useState<"events" | "spent">("events");
  const [popFrom, setPopFrom] = useState<HTMLElement | null>(null);
  const openPop = (kind: "events" | "spent", el: HTMLElement) => {
    setPopKind(kind);
    setPopFrom(el);
    setPop(true);
  };
  // 위쪽 막대(Shell TopBar)의 자리 — 막대가 그리는 자리에 이 화면의 요약 알약을 포털로 넣는다(그린 뒤에야 생기므로 읽는 쪽이 다시 확인한다)
  const barSlot = useSyncExternalStore(noopSubscribe, barSummarySlot, () => null);
  const layer = useCalLayer();
  const LayerIcon = layer === "all" ? Layers : layer === "check" ? ListChecks : CalendarDays;
  const barSummary = (
    <>
      {/* 보기 바꾸기: 일정과 체크 → 체크만 → 일정만 → …  (달력 칸이 일정과 체크로 빽빽할 때 한쪽만 이름까지 읽는다) */}
      <button type="button" className="sum-chip icon" aria-label={`달력 보기: ${CAL_LAYER_NAME[layer]}. 누르면 ${CAL_LAYER_NAME[CAL_LAYER_NEXT[layer]]}`} onClick={() => setCalLayer(CAL_LAYER_NEXT[layer])}>
        <Icon icon={LayerIcon} />
      </button>
      {monthEvents > 0 && (
        <button type="button" className="sum-chip" aria-haspopup="dialog" onClick={(e) => openPop("events", e.currentTarget)}>
          일정 {monthEvents}개
        </button>
      )}
      {monthSpent > 0 && (
        <button type="button" className="sum-chip" aria-haspopup="dialog" aria-label={`이번 달 쓴 돈 ${monthSpent.toLocaleString("ko-KR")}원`} onClick={(e) => openPop("spent", e.currentTarget)}>
          쓴 돈 {numKo(monthSpent)}
        </button>
      )}
    </>
  );

  // 막대 자리는 높이 32px 한 줄이라, 넘친 알약은 가려져 누를 수 없었다(360px 폰은 기본 글자에서도 보기 버튼만 보였다).
  // 다 들어가면 막대에, 아니면 달력 위 한 줄에 둔다. 알약 폭은 어느 자리에서나 같아 둘을 오가며 흔들리지 않는다.
  // 정수로 반올림한 폭은 1~2px 넘침을 "들어감"으로 볼 수 있어 소수 폭으로 잰다. 요약 창이 열린 동안은 옮기지 않는다(창이 줄어들 자리와 초점을 돌려줄 알약이 그대로 있게)
  const stageSlot = useRef<HTMLDivElement>(null);
  const focusedChip = useRef(-1);
  const [inBar, setInBar] = useState(true);
  useLayoutEffect(() => {
    const host = inBar ? barSlot : stageSlot.current;
    if (!barSlot || !host || pop) return;
    if (focusedChip.current >= 0) {
      const chip = host.children[focusedChip.current];
      if (chip instanceof HTMLElement) chip.focus({ preventScroll: true });
      focusedChip.current = -1;
    }
    const fit = () => {
      const chips = [...host.children].map((chip) => chip.getBoundingClientRect());
      const need = chips.reduce((sum, r) => sum + r.width, 0) + 4 * Math.max(0, chips.length - 1);
      const tall = Math.max(0, ...chips.map((r) => r.height));
      const room = barSlot.getBoundingClientRect();
      const fits = need <= room.width && tall <= room.height;
      if (fits === inBar) return;
      // 포털과 본문 사이를 옮기면 같은 버튼도 새 DOM 노드로 바뀐다.
      focusedChip.current = [...host.children].findIndex((chip) => chip === document.activeElement);
      setInBar(fits);
    };
    // 첫 그림 전에 정한다 — 관찰 콜백만 기다리면 폰에서 들어올 때마다 막대에 한 번 그렸다가 내린다
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(barSlot);
    for (const chip of host.children) observer.observe(chip);
    return () => observer.disconnect();
  }, [barSlot, inBar, pop, monthEvents, monthSpent, layer]);
  return (
    <>
      {/* 폰: 처음엔 달력만 화면에 꽉 차고(하단 메뉴는 숨고 일정 추가 버튼이 가운데로), 아래로 내리면 모아 보기와 메뉴가 나온다 */}
      <div className="cal-page" ref={page}>
        <div className="cal-stage">
          {/* 1일~말일은 달력이 보여 주니 기간 줄은 빼고, 일정·쓴 돈 요약은 위쪽 막대의 알약으로 옮겼다(날짜 칸이 그만큼 길어진다). 막대에 다 들어가지 않으면 달력 위 한 줄 */}
          <MonthHeader name="달력" sub="" />
          {barSlot && inBar && createPortal(barSummary, barSlot)}
          {barSlot && !inBar && (
            <div ref={stageSlot} className="cal-summary">
              {barSummary}
            </div>
          )}
          <section className="calendar-month" aria-label="월 달력">
            <CalendarCard month={month} cells={cells} marks={marks} spent={spent} day={day} today={today} layer={layer} onPick={pick} />
          </section>
        </div>
        <section className="cal-more" ref={more} aria-labelledby="cal-more-h" data-month-slide="">
          <div className="group-head">
            <h2 id="cal-more-h">{monthLabel(month)} 모아 보기</h2>
          </div>
          <Segmented label="달력 모아 보기" value={moreTab} onChange={setMoreTab} options={[{ value: "month", label: "할 일·일정" }, { value: "dday", label: "D-day" }]} />
          {/* 탭을 바꾸면 옛 목록은 흐려지며 빠지고 새 목록이 떠오르며 높이가 따라간다 (Morph) */}
          <Morph className="cal-overview" track=":scope > *">
            {moreTab === "dday" ? <DdayList onOpenEvent={openEvent} hold={moreHold} /> : <MonthTodo month={month} onOpenEvent={openEvent} hold={moreHold} />}
          </Morph>
        </section>
      </div>
      {hint && (
        <button type="button" className={`cal-down ${fresh ? "fresh" : ""}`} aria-label="아래로 내려 모아 보기" onClick={openMore}>
          <Icon icon={ChevronDown} />
        </button>
      )}
      <Sheet
        open={panelOpen}
        onOpenChange={(open) => { if (!open) setPanelOpen(false); }}
        title={dayTitle(day)}
        className="cal-panel"
        headerAction={<IconButton variant="close" icon={X} label="달력 패널 닫기" onClick={() => setPanelOpen(false)} />}
        footer={
          <Button size="lg" block className="cal-add" onClick={() => editEvent()}>
            {`${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일에 일정 추가`}
          </Button>
        }
      >
        <div onClickCapture={(e) => {
          // 패널 안의 체크 링크도 먼저 패널 기록을 닫고 이동한다.
          if (!(e.target as Element).closest('a[href="/check"], a[href="/check/"]') || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          closeThen(() => router.push("/check"));
        }}>
          <DayAgenda day={day} marks={marks.get(day) ?? []} onOpenEvent={editEvent} onOpenSpending={(x) => closeThen(() => openSpending(x))} hold={panelHold} />
        </div>
      </Sheet>
      <ZoomPop
        open={pop}
        onOpenChange={setPop}
        from={popFrom}
        title={
          popKind === "events" ? (
            `${monthLabel(month)} 일정 ${monthEvents}개`
          ) : (
            <>
              {monthLabel(month)} 쓴 돈 <Money value={monthSpent} />
            </>
          )
        }
      >
        {popKind === "events" ? <MonthEvents marks={monthMarks} onOpenEvent={(e) => openEvent(e)} /> : <SpendingDays rows={monthSpendings} />}
      </ZoomPop>
      <EventSheet
        key={sheet.key}
        open={sheet.open}
        event={sheet.event}
        from={sheet.from}
        date={sheet.date}
        draft={sheet.draft}
        onOpenChange={closeEvent}
        // 시트의 복사: 이 시트를 닫고(뒤로 가기 기록이 빠진 뒤) 같은 내용의 새 시트. 날짜 패널에서 왔으면 새 시트를 닫을 때 패널로 돌아간다
        onCopy={(from) => {
          afterSheet(() => setSheet((x) => ({ open: true, key: x.key + 1, date: from.start_date, from })));
          setSheet((x) => ({ ...x, open: false }));
        }}
      />
    </>
  );
}

/** 요약 창의 이번 달 일정 — 날짜별로 묶고, 줄을 누르면 고친다 */
function MonthEvents({ marks, onOpenEvent }: { marks: Mark[]; onOpenEvent: (event: CalEvent) => void }) {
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
function DayAgenda({ day, marks, onOpenEvent, onOpenSpending, hold }: { day: string; marks: Mark[]; onOpenEvent: (event?: CalEvent) => void; onOpenSpending: (spending: Spending) => void; hold: HoldActions }) {
  const { data, today } = useData();
  const s = data.settings;
  // 하루 종일(시각 없음)이 먼저, 그다음 시작 시각 순
  const events = marks.filter((m) => m.event).sort((a, b) => (a.event!.start_time ?? "").localeCompare(b.event!.start_time ?? ""));
  const incoming = marks.filter((m) => m.kind === "payday");
  const outgoing = marks.filter((m) => m.kind === "card" || m.kind === "item").sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
  const daySpendings = data.spendings.filter((x) => x.date === day).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const spentTotal = daySpendings.reduce((a, x) => a + x.amount, 0);
  const counts = [events.length ? `일정 ${events.length}개` : "", daySpendings.length ? `지출 ${daySpendings.length}건` : ""].filter(Boolean);
  return (
    <Morph className="cal-agenda" track=":scope > *, .rows > *, .ev-list > *">
      {events.length === 0 && incoming.length === 0 && outgoing.length === 0 && daySpendings.length === 0 ? (
        <div className="cal-empty" key={day}>
          <span className="cal-empty-icon" aria-hidden="true"><Icon icon={CalendarPlus} /></span>
          <p className="t">비어 있는 날이에요</p>
          <p className="s">약속이나 할 일을 남겨 두면 달력에 바로 보여요.</p>
          <Button variant="tinted" size="sm" onClick={() => onOpenEvent()}>
            일정 추가
          </Button>
        </div>
      ) : (
        <div className="cal-day-body" key={day}>
          <p className="cal-rel">{[fromToday(day, today), holidayName(day) ?? specialDayName(day) ?? "", ...counts].filter(Boolean).join(" · ")}</p>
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
                  <HoldMenu key={`${m.kind}${i}`} label={`${m.title} 메뉴`} actions={hold.forPayday()}>
                  <ListRow
                    href="/check"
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
          {daySpendings.length > 0 && (
            <section className="cal-sec" aria-labelledby="cal-spent-h">
              <div className="group-head">
                <h3 id="cal-spent-h">쓴 돈</h3>
                <span className="aside"><Money value={spentTotal} /></span>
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

function DdayList({ onOpenEvent, hold }: { onOpenEvent: (event: CalEvent) => void; hold: HoldActions }) {
  const { data, today } = useData();
  const ddays = data.events.filter((e) => e.dday)
    .map((e) => ({ e, o: nextOccurrence(e, today) }))
    .filter((x): x is { e: CalEvent; o: NonNullable<typeof x.o> } => x.o !== null)
    .sort((a, b) => a.o.start.localeCompare(b.o.start));
  return (
    <section className="group cal-ddays" aria-labelledby="dday-h">
      <div className="group-head">
        <h2 id="dday-h">D-day</h2>
      </div>
      <Card as={Morph} track=":scope > *, .rows > *">
        {ddays.length === 0 ? (
          <p className="empty">날짜를 고르고 일정 추가(+)에서 D-day를 고르면(기념일·만기) 여기에 모여요. 할 일도 D-day 세기를 켜면 같이 모여요.</p>
        ) : (
          <div className="rows">
            {ddays.map(({ e, o }) => (
              <HoldMenu key={e.id} label={`${e.title} 메뉴`} actions={hold.forEvent(o)}>
              <ListRow
                onClick={() => onOpenEvent(e)}
                trail={
                  <div className="r">
                    <Tag tone={o.start <= today ? "warning" : "neutral"}>{ddayText(o, today)}</Tag>
                  </div>
                }
              >
                <div style={{ minWidth: 0 }}>
                  <div className="t">{e.title}</div>
                  <div className="s">{o.start === o.end ? dateWithDay(o.start) : `${shortDate(o.start)} ~ ${shortDate(o.end)}`}</div>
                </div>
              </ListRow>
              </HoldMenu>
            ))}
          </div>
        )}
      </Card>
    </section>
  );
}
