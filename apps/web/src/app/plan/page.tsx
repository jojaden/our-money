"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { cameBack } from "@/lib/navigationMotion";
import { ChevronRight } from "lucide-react";
import type { HistoryRow, MonthInflow, MonthItem, Owner, Person, PlanItem } from "@/lib/types";
import { METHOD_LABEL } from "@/lib/types";
import { blankMonth, useData } from "@/lib/store";
import { upsertOp } from "@/lib/repo";
import { currentMonth, flowsOf, goalProgress, inflowsOf, itemRows, itemsOf, lanes, monthRow, nameOf, other, paydayDate, ratioA, repaysOf, sourceFor, split, type PaySource } from "@/lib/calc";
import { eul, iga, monthLabel, num, monthDay } from "@/lib/format";
import { useMatch } from "@/lib/media";
import { answer, useAnswered } from "@/lib/answered";
import { earlyDues, missingSource, type EarlyDue, partnerChanges } from "@/lib/plan";
import { FirstRun } from "@/components/MonthHeader";
import { Money } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";
import { Button } from "@/components/ds/Button";
import { PersonMark } from "@/components/ds/PersonMark";
import { ItemSheet } from "@/components/ItemSheet";
import { ImportSheet } from "@/components/ImportSheet";
import { SimulationSheet } from "@/components/SimulationSheet";
import { usePrimaryAction } from "@/components/Shell";
import { HistorySheet } from "@/components/HistorySheet";
import { EarlySheet, earlyKey } from "@/components/plan/EarlySheet";
import { ExtraSheet } from "@/components/plan/ExtraSheet";
import { RestSheet } from "@/components/plan/RestSheet";
import { FillSheet } from "@/components/plan/FillSheet";
import { PlanPane } from "@/components/plan/pane";
import { NextMonthSheet, nextMonthAsk, nextMonthKey } from "@/components/plan/NextMonthSheet";
import { PaydaySheet } from "@/components/plan/PaydaySheet";
import { SalarySheet } from "@/components/plan/SalarySheet";
import { WeddingPlan } from "@/components/wedding/WeddingPlan";
import { WeddingViews } from "@/components/wedding/WeddingViews";

/** 상대가 바꾼 기록을 어디까지 봤는지 (lib/answered) */
const SEEN = "plan-history";

/**
 * 플랜 — 돈이 어디로 오갈지 등록하는 곳. 보내고 체크하는 일은 체크 화면이 한다 (docs/design-system/plan-stages.md).
 * 위에서부터 두 사람의 남는 돈 · 정할 것 · 같이 내는 돈 · 사람마다 자기 돈 · 가끔 쓰는 것.
 */
export default function PlanPage() {
  return (
    <div className="pl-home">
      <WeddingViews name="플랜" household={<HouseholdPlan />} wedding={<WeddingPlan />} />
    </div>
  );
}

function HouseholdPlan() {
  const { data, month, today, me, batch, toast, loadHistory } = useData();
  const s = data.settings;
  // 아직 시작하지 않은 달도 빈 플랜을 그대로 보여 준다 (항목·월급을 처음 저장하면 그 달이 생긴다)
  const saved = monthRow(data, month);
  const m = saved ?? blankMonth(data, month);
  const [sheet, setSheet] = useState<{ open: boolean; item?: MonthItem; payer?: Owner; focus?: "source" }>({ open: false });
  // 체크의 `플랜에서 고치기`로 왔으면 그 항목의 등록 화면을 연다. 닫고 다른 곳에 갔다가 뒤로 왔을 때는 다시 열지 않는다
  const q = useSearchParams();
  const [asked] = useState(() => data.month_items.find((i) => i.month === month && i.id === q.get("item")));
  useEffect(() => {
    if (!asked || cameBack()) return;
    const frame = requestAnimationFrame(() => setSheet({ open: true, item: asked }));
    return () => cancelAnimationFrame(frame);
  }, [asked]);
  usePrimaryAction("항목 추가", "add", () => setSheet({ open: true }));
  const [salaryOpen, setSalaryOpen] = useState(false);
  const [payday, setPayday] = useState<Person | null>(null);
  const [extra, setExtra] = useState<{ open: boolean; inflow?: MonthInflow }>({ open: false });
  const [restFor, setRestFor] = useState<Person | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [simulationOpen, setSimulationOpen] = useState(false);
  const wide = useMatch("(min-width: 1024px)");
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [nextOpen, setNextOpen] = useState(false);
  const [fillFor, setFillFor] = useState<Person | null>(null);
  const [early, setEarly] = useState<EarlyDue | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const answered = useAnswered();

  const items = itemsOf(data, month);
  const ls = lanes(s, m, items, flowsOf(data, month));
  const rA = ratioA(s, m, items);
  const pct = Math.round(rA * 100);
  const rows = itemRows(items);
  const resting = itemRows(data.month_items.filter((i) => i.month === month && i.skipped));
  // 이 달을 만들면서 원래대로 돌아간 것 — 지난 달에는 묻지 않는다
  const ask = useMemo(() => (month >= currentMonth(s.cycle_start, today) ? nextMonthAsk(data, month) : null), [data, month, s.cycle_start, today]);

  const live = month >= currentMonth(s.cycle_start, today);

  // 상대가 바꾼 것 — 변경 기록에서 이 기기가 마지막으로 본 뒤의 것만. 처음 쓰는 기기는 지금부터 센다
  const [history, setHistory] = useState<HistoryRow[]>([]);
  useEffect(() => {
    let on = true;
    // 기록을 못 읽어도 플랜은 그대로 쓴다 (다음에 다시 읽는다)
    loadHistory(null).then((rows) => on && setHistory(rows), () => {});
    return () => {
      on = false;
    };
  }, [loadHistory, data.month_items]);
  const seen = answered(SEEN);
  const newest = history[0]?.id;
  useEffect(() => {
    if (seen === undefined && newest !== undefined) answer(SEEN, String(newest));
  }, [seen, newest]);
  const changes = useMemo(() => (live && seen !== undefined ? partnerChanges(data, history, month, me, Number(seen)) : []), [data, history, month, me, live, seen]);

  const todos: { key: string; title: string; sub: string; action: string; run: () => void }[] = [];
  if (ask && !answered(nextMonthKey(month)))
    todos.push({ key: "next", title: `${monthLabel(ask.from)}에만 바꾼 것이 있어요`, sub: `${ask.items.length + ask.salary.length}건은 원래대로 돌아왔어요`, action: "보기", run: () => setNextOpen(true) });
  if (live)
    for (const l of ls)
      if (l.left < 0 && l.income > 0) todos.push({ key: `short-${l.person}`, title: `${nameOf(s, l.person)} 월급이 부족해요`, sub: `${num(-l.left)}원`, action: "채우기", run: () => setFillFor(l.person) });
  const earlies = live ? earlyDues(data, month, today).filter((e) => e.due >= today && !answered(earlyKey(e))) : [];
  if (earlies.length > 0) {
    // 하나씩 묻는다 — 정하면 다음 것이 올라온다
    const [e] = earlies;
    todos.push({
      key: "early",
      title: `${iga(e.item.name)} 월급보다 먼저 나가요`,
      sub: [`${monthDay(e.due)} · ${nameOf(s, e.person)} 월급 ${monthDay(e.payday)}`, earlies.length > 1 ? `그 밖에 ${earlies.length - 1}건` : null].filter(Boolean).join(" · "),
      action: "정하기",
      run: () => setEarly(e),
    });
  }
  if (live)
    for (const i of missingSource(data, month).filter((x, n, list) => !x.pair_id || list.findIndex((y) => y.pair_id === x.pair_id) === n))
      todos.push({ key: `source-${i.id}`, title: `${i.name} ${i.method === "card_auto" ? "낼 카드가" : "보낼 통장이"} 없어요`, sub: `${num(i.amount)}원`, action: "고르기", run: () => setSheet({ open: true, item: i, focus: "source" }) });
  if (changes.length > 0) {
    const [c] = changes;
    const verb = c.op === "insert" ? "넣었어요" : c.op === "delete" || c.item?.skipped ? "뺐어요" : "바꿨어요";
    todos.push({
      key: "partner",
      title: `${iga(nameOf(s, other(me)))} ${eul(c.name)} ${verb}`,
      sub: changes.length > 1 ? `그 밖에 ${changes.length - 1}건도 바뀌었어요` : c.mine ? `${nameOf(s, me)} 몫 ${num(c.mine[0])} → ${num(c.mine[1])}원` : c.item ? "내 몫은 그대로예요" : "이번 달 플랜에서 빠졌어요",
      action: "보기",
      run: () => {
        answer(SEEN, String(newest ?? c.id));
        if (changes.length === 1 && c.item && !c.item.skipped) setSheet({ open: true, item: c.item });
        else setHistoryOpen(true);
      },
    });
  }

  const accName = (id: string | null) => (id ? data.accounts.find((a) => a.id === id)?.name ?? "삭제된 계좌" : null);
  const whereOf = (x: PaySource) => (x.method === "card_auto" ? accName(x.card_id) : accName(x.account_id)) ?? (x.method === "cash" ? METHOD_LABEL.cash : null);

  const wake = (r: (typeof rows)[number]) => {
    const list = r.partner ? [r.item, r.partner] : [r.item];
    void batch([upsertOp("month_items", list.map((i) => ({ ...i, skipped: false })))]).then((ok) => ok && toast(`${r.item.name}을(를) 다시 넣었어요`));
  };

  const renderRow = ({ item: i, partner: p }: (typeof rows)[number]) => {
    const plan = i.plan_item_id ? data.plan_items.find((x) => x.id === i.plan_item_id) : undefined;
    const goal = plan ? goalProgress(data, plan) : null;
    // 나눠 냈거나 B 몫을 따로 정했으면 사람마다 나가는 곳
    const [wa, wb] = p ? [whereOf(i), whereOf(p)] : [whereOf(sourceFor(i, "a")), whereOf(sourceFor(i, "b"))];
    const where = wa === wb ? wa : `${nameOf(s, "a")} ${wa ?? "미정"} · ${nameOf(s, "b")} ${wb ?? "미정"}`;
    const sub = [i.due_day ? `${i.due_day}일` : null, where, goal ? `목표의 ${Math.floor((goal.saved / goal.target) * 100)}%` : null, !i.plan_item_id ? `${monthLabel(month)}만` : periodText(plan)].filter(Boolean).join(" · ");
    const each = p ? { a: i.amount, b: p.amount } : i.payer === "joint" && !i.funded_by ? split(i.amount, rA) : null;
    const payer = !p && i.funded_by && i.funded_by !== i.payer ? i.funded_by : null;
    return (
      <li key={i.id}>
        <button type="button" className="pl-row" onClick={() => setSheet({ open: true, item: i })}>
          <span className="t">{i.name}</span>
          <Money value={p ? i.amount + p.amount : i.amount} />
          <span className={`s${where ? "" : " warn"}`}>{where ? sub : ["통장을 골라 주세요", sub].filter(Boolean).join(" · ")}</span>
          {payer && (
            <span className="who">
              <PersonMark owner={payer} size={16} />
              {iga(nameOf(s, payer))} {i.repay_in === 0 ? "먼저 내요" : "내요"}
            </span>
          )}
          {each && (
            <span className="each">
              {(["a", "b"] as const).map((x) => (
                <span key={x}>
                  <PersonMark owner={x} size={16} label={nameOf(s, x)} />
                  {num(each[x])}
                </span>
              ))}
            </span>
          )}
        </button>
      </li>
    );
  };

  const section = (owner: Owner) => {
    const of = (r: (typeof rows)[number]) => (r.partner ? "joint" : r.item.payer) === owner;
    const mine = rows.filter(of);
    const rests = resting.filter(of);
    // 지난달에 상대가 내준 돈 갚기 — 지난달 항목에서 계산한 줄이라 고치는 곳도 그 달이다
    const came = owner === "joint" ? [] : inflowsOf(data, month).filter((f) => f.person === owner);
    const debts = repaysOf(data, month).filter((r) => r.from === owner && r.item.month !== month);
    const total = mine.reduce((t, r) => t + r.item.amount + (r.partner?.amount ?? 0), 0) + debts.reduce((t, r) => t + r.amount, 0);
    const title = owner === "joint" ? "같이 내는 돈" : `${nameOf(s, owner)} 돈`;
    return (
      <section className="pl-sec" aria-labelledby={`pl-${owner}`}>
        <div className="pl-sec-head">
          <PersonMark owner={owner} size={24} />
          <h2 id={`pl-${owner}`}>{title}</h2>
          {owner === "joint" && (
            <button type="button" className="pl-ratio num" aria-label={`나누는 비율 ${nameOf(s, "a")} ${pct}, ${nameOf(s, "b")} ${100 - pct}, 바꾸기`} onClick={() => setSalaryOpen(true)}>
              {pct} : {100 - pct}
            </button>
          )}
          {total > 0 && <Money value={total} />}
        </div>
        <div className="pl-card">
        {mine.length + rests.length + debts.length + came.length === 0 ? (
          <p className="pl-empty">{owner === "joint" ? "월세, 관리비, 생활비처럼 둘이 나눠 낼 돈을 넣어 주세요" : `${nameOf(s, owner)} 보험료, 적금, 용돈을 넣어 주세요`}</p>
        ) : (
          <ul className="pl-list">
            {mine.map(renderRow)}
            {came.map((f) => (
              <li key={f.id}>
                <button type="button" className="pl-row" onClick={() => setExtra({ open: true, inflow: f })}>
                  <span className="t">{f.kind === "withdraw" ? `${f.name || "모아 둔 돈"}에서 꺼내기` : f.name || "더 들어온 돈"}</span>
                  <span className="pl-in">
                    +<Money value={f.amount} />
                  </span>
                  <span className="s">{monthLabel(month)}만 {f.kind === "withdraw" ? "꺼내 쓰는 돈" : "더 들어온 돈"}</span>
                </button>
              </li>
            ))}
            {debts.map((r) => (
              <li key={`repay-${r.item.id}`} className="pl-row">
                <span className="t">{nameOf(s, r.to)}에게 갚기</span>
                <Money value={r.amount} />
                <span className="s">
                  {monthDay(paydayDate(month, s, r.from))} · {monthLabel(r.item.month)} {r.item.name}
                </span>
              </li>
            ))}
            {rests.map((r) => (
              <li key={r.item.id} className="pl-row rest">
                <span className="t">{r.item.name}</span>
                <Button variant="tinted" size="sm" aria-label={`${r.item.name} 다시 넣기`} onClick={() => wake(r)}>
                  다시 넣기
                </Button>
                <span className="s">{monthLabel(month)}은 쉬어요</span>
              </li>
            ))}
          </ul>
        )}
        </div>
      </section>
    );
  };

  const more = (label: string, run: () => void, value?: number) => (
    <button type="button" className="pl-more" onClick={run}>
      <span>{label}</span>
      {value ? <Money value={value} /> : null}
      <Icon icon={ChevronRight} size={16} />
    </button>
  );

  return (
    <>
      {!saved && <FirstRun inPlan />}

      <div className="pl-cols">
      <div className="pl-side">
      <div className="pl-people">
        {ls.map((l) => (
          <button type="button" key={l.person} onClick={() => setPayday(l.person)}>
            <span className="n">
              <PersonMark owner={l.person} size={24} />
              <span>{nameOf(s, l.person)}</span>
              <Icon icon={ChevronRight} size={16} />
            </span>
            <span className={`left${l.left < 0 ? " neg" : ""}`}>
              <Money value={Math.abs(l.left)} />
              <span className="s">{l.left < 0 ? "부족해요" : "남아요"}</span>
            </span>
            <span className="pay">
              {monthDay(paydayDate(month, s, l.person))} 월급
              <Money value={l.income} />
            </span>
          </button>
        ))}
      </div>

      {todos.length > 0 && (
        <section className="pl-todo" aria-labelledby="pl-todo-h">
          <h2 id="pl-todo-h">
            정할 것 <span className="num">{todos.length}</span>
          </h2>
          <ul>
            {todos.map((t) => (
              <li key={t.key}>
                <span className="t">{t.title}</span>
                <span className="s">{t.sub}</span>
                <Button variant="tinted" size="sm" aria-label={`${t.title}, ${t.action}`} onClick={t.run}>
                  {t.action}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      </div>

      <div className="pl-list">
      <div className="pl-secs">
        {section("joint")}
        {section("a")}
        {section("b")}
      </div>

      <div className="pl-mores">
        {more("이번 달 더 들어온 돈", () => setExtra({ open: true }), m.extra_income)}
        {more("바꾸면 어떻게 될지 계산하기", () => setSimulationOpen(true))}
        {saved && data.months.length > 1 && more("다른 달에서 가져오기", () => setImportOpen(true))}
      </div>

      </div>
      {/* 넓은 화면: 고른 것이 오른쪽 이 자리에 열린다 */}
      {wide && <div className="pane-host" ref={setHost} />}
      </div>

      <PlanPane.Provider value={wide ? host : null}>
      <PaydaySheet person={payday} onClose={() => setPayday(null)} onSalary={() => setSalaryOpen(true)} onFill={live ? setFillFor : undefined} onRest={live ? setRestFor : undefined} />
      <FillSheet person={fillFor} onClose={() => setFillFor(null)} />
      <EarlySheet due={early} onClose={() => setEarly(null)} />
      <HistorySheet open={historyOpen} onOpenChange={setHistoryOpen} />
      <SalarySheet open={salaryOpen} onOpenChange={setSalaryOpen} />
      <NextMonthSheet open={nextOpen} onOpenChange={setNextOpen} ask={ask} month={month} />
      <ItemSheet open={sheet.open} item={sheet.item} payer={sheet.payer} focus={sheet.focus} onOpenChange={(open) => setSheet((x) => ({ ...x, open }))} />
      <ExtraSheet open={extra.open} inflow={extra.inflow} onOpenChange={(open) => setExtra((x) => ({ ...x, open }))} />
      <RestSheet person={restFor} onClose={() => setRestFor(null)} />
      <ImportSheet open={importOpen} onOpenChange={setImportOpen} />
      <SimulationSheet open={simulationOpen} onOpenChange={setSimulationOpen} data={data} month={m} today={today} />
      </PlanPane.Provider>
    </>
  );
}

/** 플랜 항목의 기간 — "3월~8월", "12월까지", "3월부터" (정하지 않았으면 null) */
function periodText(p: PlanItem | undefined): string | null {
  if (!p || (!p.start_month && !p.end_month)) return null;
  if (p.start_month && p.end_month) return `${monthLabel(p.start_month)}~${monthLabel(p.end_month)}`;
  return p.end_month ? `${monthLabel(p.end_month)}까지` : `${monthLabel(p.start_month!)}부터`;
}
