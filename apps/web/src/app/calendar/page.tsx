"use client";

import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, X } from "lucide-react";
import { Icon } from "@/components/ds/Icon";
import type { CalEvent } from "@/lib/types";
import { HoldMenu } from "@/components/HoldMenu";
import { useHoldActions, type HoldActions } from "@/components/holdActions";
import { useSpendingsFrom } from "@/lib/useSpendingsFrom";
import { useData } from "@/lib/store";
import { ddayText, isDay, marksIn, monthGrid, nextOccurrence, rangeDays, rangeOf, rangeText, spentByDay, type Mark, type Range } from "@/lib/calendar";
import { leaveSummary, resetSummary } from "@/lib/summaryNav";
import { dateWithDay, monthLabel, shortDate } from "@/lib/format";
import { MonthHeader } from "@/components/MonthHeader";
import { Money } from "@/components/ui";
import { afterSheet } from "@/components/ds/Layer";
import { Sheet } from "@/components/ds/Sheet";
import { Segmented } from "@/components/ds/Segmented";
import { EventSheet, quickEvent } from "@/components/EventSheet";
import type { QuickDraft } from "@/components/QuickAdd";
import { MonthTodo } from "@/components/MonthTodo";
import { DayAgenda, MonthEvents, dayTitle } from "@/components/DayAgenda";
import { CalendarViews, useViewDrag } from "@/components/calendarMotion";
import { CalendarWeek, DayDetail } from "@/components/CalendarWeek";
import { useMatch } from "@/lib/media";
import { monthOf } from "@/lib/calc";
import { syncView, useWeekView } from "@/lib/calendarView";
import { CalendarCard } from "@/components/CalendarCard";
import { CalendarSummary } from "@/components/CalendarSummary";
import { useCalLayer } from "@/lib/calendarLayer";
import { useCalendarStage } from "@/components/calendarStage";
import { Morph, slideIn } from "@/components/Morph";
import { PeriodSummary } from "@/components/PeriodSummary";
import { SpendingDays } from "@/components/SpendingDays";
import { ZoomPop } from "@/components/ZoomPop";
import { usePrimaryAction, useSheets } from "@/components/Shell";
import { useFirstHint } from "@/components/hints";
import { Button, IconButton } from "@/components/ds/Button";
import { Tag } from "@/components/ds/Tag";
import { Card } from "@/components/ds/Card";
import { ListRow } from "@/components/ds/ListRow";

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
  return range ? <PeriodView range={range} /> : <CalendarMonth key={q.toString()} linkedDay={q.get("day")} />;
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

/** 월 달력은 화면을 꽉 채우고, 날짜 내역은 누를 때 아래 패널로, 이번 달 할 일·일정·D-day 는 달력 아래(내려서 본다)에 둔다. */
function CalendarMonth({ linkedDay }: { linkedDay: string | null }) {
  const { data, today, calDay: day, setCalDay, setLinkedMonth, upsert, toast } = useData();
  const month = day.slice(0, 7);
  const router = useRouter();
  const { openSpending } = useSheets();
  const cells = monthGrid(month);
  const marks = marksIn(data, cells[0], cells[cells.length - 1]);
  const spent = spentByDay(data, cells[0], cells[cells.length - 1]);
  const spending = useSpendingsFrom(cells[0]);
  // 모아 보기의 할 일은 가계부 기간으로 센다. 시작일이 25일이면 12월 26일의 할 일은 1월 가계부에 있다
  const bookMonth = monthOf(day, data.settings.cycle_start);
  const inMonth = (d: string) => d.slice(0, 7) === month;
  // 날짜 패널을 열어 둔 날. 다른 달의 날을 누르면 달이 넘어가 그날이 고른 날이 된 뒤에 열린다
  const [panelDay, setPanelDay] = useState<string | null>(null);
  // 넓은 화면은 오른쪽에 고른 날이 늘 펼쳐져 있어 날짜 창을 열지 않는다
  const wide = useMatch("(min-width: 1024px)");
  const panelOpen = !wide && panelDay === day;
  useLayoutEffect(() => {
    // 주소의 날짜는 그 기록에서 한 번만 쓴다 — 다른 화면에서 돌아올 때마다 되돌아가지 않게.
    // 주소에서 지우면 Next 가 화면을 새로 만들어 막 연 창이 닫히므로 기록에 표시만 남긴다
    if (!isDay(linkedDay) || window.history.state?.calLinked) return;
    window.history.replaceState({ ...window.history.state, calLinked: true }, "");
    setCalDay(linkedDay, 0);
    queueMicrotask(() => setPanelDay(linkedDay));
    syncView();
  }, [linkedDay, setCalDay]);
  useFirstHint("hold", "일정·할 일 줄을 꾹 누르면 수정·복사·공유 메뉴가 나와요", panelOpen);
  /** 편집 시트를 닫으면 돌아갈 창 */
  const back = useRef<"day" | "more" | null>(null);
  const [moreTab, setMoreTab] = useState<"month" | "dday">("month");
  const [moreOpen, setMoreOpen] = useState(false);
  const week = useWeekView();
  useCalendarStage(!week);
  const view = useRef<HTMLDivElement>(null);
  useViewDrag(view);
  const [sheet, setSheet] = useState<{ open: boolean; key: number; event?: CalEvent; date: string; draft?: QuickDraft; from?: CalEvent }>({ open: false, key: 0, date: day });
  useEffect(resetSummary, []);
  // 볼 것이 없는 날은 고르기만 한다. 일정은 아래 "일정 추가"(고른 날짜)로 더한다
  const hasDay = (date: string) => spending.state !== "ready" || Boolean((inMonth(date) ? marks : marksIn(data, date, date)).get(date)?.length) || data.spendings.some((x) => x.date === date);
  const pick = (date: string, openDay: boolean) => {
    setPanelDay(openDay && !wide && hasDay(date) ? date : null);
    setCalDay(date);
  };
  const openEvent = (event?: CalEvent, date = day, draft?: QuickDraft) => setSheet((x) => ({ open: true, key: x.key + 1, event, date, draft }));
  // 열린 창이 쌓은 기록을 되돌린 뒤 편집·지출 시트를 연다. 뒤로가기가 페이지를 건너뛰지 않게 한다. 주간 본문처럼 열린 창이 없으면 바로 연다
  const closeThen = (run: () => void) => {
    afterSheet(run);
    setPanelDay(null);
    setMoreOpen(false);
  };
  const opened = () => (panelOpen ? "day" : moreOpen ? "more" : null);
  const editEvent = (event?: CalEvent) => {
    back.current = opened();
    closeThen(() => openEvent(event));
  };
  // 꾹 누르기의 복사: 같은 내용으로 새 일정 시트를 연다 (날짜만 바꿔 저장하면 하나 더 생긴다)
  const copyEvent = (from: CalEvent) => {
    back.current = opened();
    closeThen(() => setSheet((x) => ({ open: true, key: x.key + 1, date: moreOpen ? from.start_date : day, from })));
  };
  const leave = (path: string, to?: string) =>
    closeThen(() => {
      if (to) setLinkedMonth(to, path);
      router.push(path);
    });
  const hold = useHoldActions({ go: leave, edit: editEvent, copy: copyEvent, editSpending: (x) => closeThen(() => openSpending(x)) });
  const closeEvent = (open: boolean) => {
    if (!open && back.current) {
      const to = back.current;
      back.current = null;
      afterSheet(() => (to === "day" ? setPanelDay(day) : setMoreOpen(true)));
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
  // 체크 링크는 열린 창의 기록을 먼저 닫고, 그 항목이 든 가계부 달로 연다
  const leaveByLink = (e: React.MouseEvent) => {
    const link = (e.target as Element).closest<HTMLElement>("a[data-check-month]");
    if (!link || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    leave(`/check/${new URL(link.getAttribute("href")!, location.href).search}`, link.dataset.checkMonth);
  };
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
  const layer = useCalLayer();
  return (
    <>
      <MonthHeader name="달력" sub="" />
      <div className="cal-cols" onClickCapture={leaveByLink}>
        <CalendarViews week={week} box={view}>
          {week ? (
            <CalendarWeek detail={!wide} onOpenEvent={editEvent} onOpenSpending={openSpending} hold={hold} />
          ) : (
            <div className="cal-stage">
              <CalendarSummary events={monthEvents} spent={monthSpent} spending={spending} onOpen={openPop} onMore={() => setMoreOpen(true)} />
              <section className="calendar-month" aria-label="월 달력">
                <CalendarCard month={month} cells={cells} marks={marks} spent={spent} day={day} today={today} layer={layer} onPick={pick} />
              </section>
            </div>
          )}
        </CalendarViews>
        {wide && (
          <aside className="cal-side" aria-label="고른 날">
            <DayDetail pane day={day} marks={marks.get(day) ?? []} spending={spending} onOpenEvent={editEvent} onOpenSpending={openSpending} hold={hold} />
            <Button size="lg" block className="cal-add" onClick={() => editEvent()}>
              {`${dayText}에 일정 추가`}
            </Button>
          </aside>
        )}
      </div>
      <Sheet
        open={panelOpen}
        onOpenChange={(open) => { if (!open) setPanelDay(null); }}
        title={dayTitle(day)}
        className="cal-panel"
        headerAction={<IconButton variant="close" icon={X} label="달력 패널 닫기" onClick={() => setPanelDay(null)} />}
        footer={
          <Button size="lg" block className="cal-add" onClick={() => editEvent()}>
            {`${dayText}에 일정 추가`}
          </Button>
        }
      >
        <div onClickCapture={leaveByLink}>
          <DayAgenda day={day} spending={spending} marks={marks.get(day) ?? []} onOpenEvent={editEvent} onOpenSpending={(x) => closeThen(() => openSpending(x))} hold={hold} />
        </div>
      </Sheet>
      <Sheet open={moreOpen} onOpenChange={setMoreOpen} title={`${monthLabel(bookMonth)} 모아 보기`}>
        <Segmented label="달력 모아 보기" value={moreTab} onChange={setMoreTab} options={[{ value: "month", label: "할 일·일정" }, { value: "dday", label: "D-day" }]} />
        <div onClickCapture={leaveByLink}>
          {/* 탭을 바꾸면 옛 목록은 흐려지며 빠지고 새 목록이 떠오르며 높이가 따라간다 (Morph) */}
          <Morph className="cal-overview" track=":scope > *">
            {moreTab === "dday" ? <DdayList onOpenEvent={editEvent} hold={hold} /> : <MonthTodo month={bookMonth} onOpenEvent={editEvent} hold={hold} />}
          </Morph>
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
