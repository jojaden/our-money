"use client";

import { useMemo, useState } from "react";
import type { Data, Month, Person } from "@/lib/types";
import { useData } from "@/lib/store";
import { deleteOp, upsertOp } from "@/lib/repo";
import { likeBefore, monthOnlyChanges, monthRow, nameOf, paydayDate, type MonthOnlyChange } from "@/lib/calc";
import { answer } from "@/lib/answered";
import { draftOf, leftOf } from "@/lib/plan";
import { iga, monthLabel, num, monthDay } from "@/lib/format";
import { Sheet } from "@/components/ds/Sheet";
import { Segmented } from "@/components/ds/Segmented";
import { Button } from "@/components/ds/Button";
import { Block, Left, Pair } from "./parts";
import { usePlanPane } from "./pane";

/** 월급도 '1월만' 바꿨으면 새 달은 설정의 월급으로 시작한다 */
interface SalaryChange {
  person: Person;
  was: number;
  now: number;
}

export interface NextMonthAsk {
  from: string;
  items: MonthOnlyChange[];
  salary: SalaryChange[];
}

export const nextMonthKey = (month: string) => `next:${month}`;

export function nextMonthAsk(data: Data, month: string): NextMonthAsk | null {
  const m = monthRow(data, month);
  const from = data.months.map((x) => x.id).filter((id) => id < month).sort().pop();
  const prev = from ? monthRow(data, from) : null;
  if (!m || !from || !prev) return null;
  const salary = (["a", "b"] as const).flatMap((person): SalaryChange[] => {
    const [was, now, base] = person === "a" ? [prev.income_a, m.income_a, data.settings.salary_a] : [prev.income_b, m.income_b, data.settings.salary_b];
    return was > 0 && was !== now && now === base ? [{ person, was, now }] : [];
  });
  const items = monthOnlyChanges(data, from, month);
  return items.length + salary.length > 0 ? { from, items, salary } : null;
}

/** 무엇이 달랐는지 한 줄 */
function describe(data: Data, c: MonthOnlyChange, label: string): string {
  const s = data.settings;
  const [was, plan] = [c.was[0], c.plan[0]];
  if (c.was.every((i) => i.skipped)) return `${label}만 쉬었어요`;
  const total = (rows: { amount: number }[]) => rows.reduce((a, i) => a + i.amount, 0);
  if (total(c.was) !== total(c.plan)) return `${label}만 ${num(total(c.was))}원 · 원래 ${num(total(c.plan))}원`;
  if ((was.funded_by ?? null) !== (plan.funded_by ?? null)) return was.funded_by ? `${label}만 ${iga(nameOf(s, was.funded_by))} 냈어요` : `${label}만 원래대로 냈어요`;
  if (was.due_day !== plan.due_day) return `${label}만 ${was.due_day ? `${was.due_day}일` : "날짜 없음"} · 원래 ${plan.due_day ? `${plan.due_day}일` : "날짜 없음"}`;
  return `${label}만 다르게 나갔어요`;
}

/**
 * 새 달이 만들어진 뒤 지난달에만 바꾼 것을 어떻게 할지 묻는다. 새 달은 이미 원래 플랜대로 있어 닫아도 달라지는 것이 없고,
 * '1월처럼'을 고른 것만 고친다.
 */
export function NextMonthSheet({ open, onOpenChange, ask, month }: { open: boolean; onOpenChange: (v: boolean) => void; ask: NextMonthAsk | null; month: string }) {
  const { data, batch, toast } = useData();
  const pane = usePlanPane();
  const [keep, setKeep] = useState<string[]>([]);
  // 닫히는 동안에도 내용이 남게 마지막으로 물은 것을 들고 있는다
  const [shown, setShown] = useState(ask);
  if (open && ask && shown !== ask) setShown(ask);
  const s = data.settings;
  const before = shown ? monthLabel(shown.from) : "";

  const change = useMemo(() => {
    const rows = (shown?.items ?? []).filter((c) => keep.includes(c.planId)).map((c) => likeBefore(c, month));
    const m = monthRow(data, month);
    const paid = (shown?.salary ?? []).filter((x) => keep.includes(`salary-${x.person}`));
    const months: Month[] = m && paid.length ? [{ ...m, ...Object.fromEntries(paid.map((x) => [x.person === "a" ? "income_a" : "income_b", x.was])) }] : [];
    return { items: rows.flatMap((r) => r.rows), drop: rows.flatMap((r) => r.drop), months };
  }, [shown, keep, data, month]);
  const left = useMemo(() => leftOf(draftOf(data, change), month), [data, change, month]);
  if (!shown) return null;

  const total = shown.items.length + shown.salary.length;
  const choose = (key: string, name: string, sub: string) => (
    <div className="pl-group pl-choice" key={key}>
      <div className="t">{name}</div>
      <div className="s">{sub}</div>
      <Segmented
        label={name}
        value={keep.includes(key) ? "keep" : "back"}
        onChange={(v) => setKeep((k) => (v === "keep" ? [...k, key] : k.filter((x) => x !== key)))}
        options={[
          { value: "back", label: "원래대로" },
          { value: "keep", label: `${before}처럼` },
        ]}
      />
    </div>
  );
  const short = (["a", "b"] as const).find((p) => left[p] < 0);

  const save = async () => {
    const ops = [
      ...(change.months.length ? [upsertOp("months", change.months)] : []),
      ...(change.items.length ? [upsertOp("month_items", change.items)] : []),
      ...(change.drop.length ? [deleteOp("month_items", change.drop)] : []),
    ];
    onOpenChange(false);
    if (ops.length && !(await batch(ops))) return;
    answer(nextMonthKey(month));
    toast(ops.length ? `${monthLabel(month)}에도 ${before}처럼 ${keep.length}건을 바꿨어요` : `${monthLabel(month)}은 원래 플랜대로예요`);
  };

  return (
    <Sheet
      {...pane}
      open={open}
      onOpenChange={onOpenChange}
      page
      keep={keep.length > 0}
      className="planpage"
      title={`${before}에만 바꾼 것이 ${total}건 있어요`}
      footer={
        <Button size="lg" block onClick={save}>
          이렇게 하기
        </Button>
      }
    >
      <p className="pl-lead">{monthLabel(month)}에는 어떻게 할까요?</p>
      {shown.salary.map((x) => choose(`salary-${x.person}`, `${nameOf(s, x.person)} 월급`, `${before}만 ${num(x.was)}원 · 원래 ${num(x.now)}원`))}
      {shown.items.map((c) => choose(c.planId, c.plan[0].payer === "joint" || c.plan[0].pair_id ? c.name : `${nameOf(s, c.plan[0].payer)} ${c.name}`, describe(data, c, before)))}
      <Left data={data} left={left} title={`${monthLabel(month)}에 남는 돈`} note={short && `이대로면 ${monthLabel(month)}에 ${nameOf(s, short)} 월급이 ${num(-left[short])}원 부족해요.`} />
      <Block title="월급날">
        {(["a", "b"] as const).map((p) => (
          <Pair key={p} label={nameOf(s, p)}>
            {monthDay(paydayDate(month, s, p))}
          </Pair>
        ))}
      </Block>
    </Sheet>
  );
}
