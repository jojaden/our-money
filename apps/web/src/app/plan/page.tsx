"use client";

import { useMemo, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import type { MonthItem, Owner, Person, PlanItem } from "@/lib/types";
import { METHOD_LABEL } from "@/lib/types";
import { blankMonth, useData } from "@/lib/store";
import { upsertOp } from "@/lib/repo";
import { currentMonth, flowsOf, goalProgress, itemRows, itemsOf, lanes, monthRow, nameOf, paydayDate, ratioA, sourceFor, split, type PaySource } from "@/lib/calc";
import { iga, monthLabel, num, shortDate } from "@/lib/format";
import { useAnswered } from "@/lib/answered";
import { FirstRun, MonthHeader } from "@/components/MonthHeader";
import { Money } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";
import { Button } from "@/components/ds/Button";
import { PersonMark } from "@/components/ds/PersonMark";
import { IncomeSheet, ItemSheet } from "@/components/ItemSheet";
import { ImportSheet } from "@/components/ImportSheet";
import { SimulationSheet } from "@/components/SimulationSheet";
import { usePrimaryAction } from "@/components/Shell";
import { NextMonthSheet, nextMonthAsk, nextMonthKey } from "@/components/plan/NextMonthSheet";
import { PaydaySheet } from "@/components/plan/PaydaySheet";
import { SalarySheet } from "@/components/plan/SalarySheet";

/**
 * 플랜 — 돈이 어디로 오갈지 등록하는 곳. 보내고 체크하는 일은 체크 화면이 한다 (docs/design-system/plan-stages.md).
 * 위에서부터 두 사람의 남는 돈 · 정할 것 · 같이 내는 돈 · 사람마다 자기 돈 · 가끔 쓰는 것.
 */
export default function PlanPage() {
  const { data, month, today, batch, toast } = useData();
  const s = data.settings;
  // 아직 시작하지 않은 달도 빈 플랜을 그대로 보여 준다 (항목·월급을 처음 저장하면 그 달이 생긴다)
  const saved = monthRow(data, month);
  const m = saved ?? blankMonth(data, month);
  const [sheet, setSheet] = useState<{ open: boolean; item?: MonthItem; payer?: Owner }>({ open: false });
  usePrimaryAction("항목 추가", "add", () => setSheet({ open: true }));
  const [salaryOpen, setSalaryOpen] = useState(false);
  const [payday, setPayday] = useState<Person | null>(null);
  const [incomeOpen, setIncomeOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [simulationOpen, setSimulationOpen] = useState(false);
  const [nextOpen, setNextOpen] = useState(false);
  const answered = useAnswered();

  const items = itemsOf(data, month);
  const ls = lanes(s, m, items, flowsOf(data, month));
  const rA = ratioA(s, m, items);
  const pct = Math.round(rA * 100);
  const rows = itemRows(items);
  const resting = itemRows(data.month_items.filter((i) => i.month === month && i.skipped));
  // 이 달을 만들면서 원래대로 돌아간 것 — 지난 달에는 묻지 않는다
  const ask = useMemo(() => (month >= currentMonth(s.cycle_start, today) ? nextMonthAsk(data, month) : null), [data, month, s.cycle_start, today]);

  const todos: { key: string; title: string; sub: string; action: string; run: () => void }[] = [];
  if (ask && !answered(nextMonthKey(month)))
    todos.push({ key: "next", title: `${monthLabel(ask.from)}에만 바꾼 것이 있어요`, sub: `${ask.items.length + ask.salary.length}건은 원래대로 돌아왔어요`, action: "보기", run: () => setNextOpen(true) });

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
              {iga(nameOf(s, payer))} 내요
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
    const title = owner === "joint" ? "같이 내는 돈" : `${nameOf(s, owner)} 돈`;
    return (
      <section className="pl-sec" aria-labelledby={`pl-${owner}`}>
        <div className="pl-sec-head">
          <h2 id={`pl-${owner}`}>{title}</h2>
          {owner === "joint" && (
            <button type="button" className="pl-ratio num" aria-label={`나누는 비율 ${nameOf(s, "a")} ${pct}, ${nameOf(s, "b")} ${100 - pct}, 바꾸기`} onClick={() => setSalaryOpen(true)}>
              {pct} : {100 - pct}
            </button>
          )}
          <button type="button" className="pl-add" aria-label={`${title}에 항목 추가`} onClick={() => setSheet({ open: true, payer: owner })}>
            <Icon icon={Plus} size={16} />
            추가
          </button>
        </div>
        {mine.length + rests.length === 0 ? (
          <p className="pl-empty">{owner === "joint" ? "월세, 관리비, 생활비처럼 둘이 나눠 낼 돈을 넣어 주세요" : `${nameOf(s, owner)} 보험료, 적금, 용돈을 넣어 주세요`}</p>
        ) : (
          <ul className="pl-list">
            {mine.map(renderRow)}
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
    <div className="pl-home">
      <MonthHeader name="플랜" />

      {!saved && <FirstRun inPlan />}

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
              {shortDate(paydayDate(month, s, l.person))} 월급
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

      <div className="pl-secs">
        {section("joint")}
        {section("a")}
        {section("b")}
      </div>

      <div className="pl-mores">
        {more("이번 달 더 들어온 돈", () => setIncomeOpen(true), m.extra_income)}
        {more("바꾸면 어떻게 될지 계산하기", () => setSimulationOpen(true))}
        {saved && data.months.length > 1 && more("다른 달에서 가져오기", () => setImportOpen(true))}
      </div>

      <PaydaySheet person={payday} onClose={() => setPayday(null)} onSalary={() => setSalaryOpen(true)} />
      <SalarySheet open={salaryOpen} onOpenChange={setSalaryOpen} />
      <NextMonthSheet open={nextOpen} onOpenChange={setNextOpen} ask={ask} month={month} />
      <ItemSheet open={sheet.open} item={sheet.item} payer={sheet.payer} onOpenChange={(open) => setSheet((x) => ({ ...x, open }))} />
      <IncomeSheet open={incomeOpen} onOpenChange={setIncomeOpen} />
      <ImportSheet open={importOpen} onOpenChange={setImportOpen} />
      <SimulationSheet open={simulationOpen} onOpenChange={setSimulationOpen} data={data} month={m} today={today} />
    </div>
  );
}

/** 플랜 항목의 기간 — "3월~8월", "12월까지", "3월부터" (정하지 않았으면 null) */
function periodText(p: PlanItem | undefined): string | null {
  if (!p || (!p.start_month && !p.end_month)) return null;
  if (p.start_month && p.end_month) return `${monthLabel(p.start_month)}~${monthLabel(p.end_month)}`;
  return p.end_month ? `${monthLabel(p.end_month)}까지` : `${monthLabel(p.start_month!)}부터`;
}
