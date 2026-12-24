"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Person, Settings } from "@/lib/types";
import { blankMonth, useData } from "@/lib/store";
import { upsertOp } from "@/lib/repo";
import { fundOf, itemsOf, monthRow, nameOf, paydayDate, paydayOf, ratioA, salaryAccount, split } from "@/lib/calc";
import { draftOf, leftOf } from "@/lib/plan";
import { monthLabel, num, monthDay } from "@/lib/format";
import { Money } from "@/components/ui";
import { Sheet } from "@/components/ds/Sheet";
import { Segmented } from "@/components/ds/Segmented";
import { Button } from "@/components/ds/Button";
import { Label } from "@/components/ds/Label";
import { Icon } from "@/components/ds/Icon";
import { AmountInput } from "@/components/ds/AmountInput";
import { amountError, MAX_AMOUNT } from "@/components/ds/logic";
import { PersonMark } from "@/components/ds/PersonMark";
import { Block, Left } from "./parts";
import { laterMonths } from "@/lib/plan";
import { usePlanPane } from "./pane";

type Mode = Settings["split_mode"];
const PEOPLE: Person[] = ["a", "b"];

/** 월급과 나누기 — 두 사람 월급(이번 달만 · 매달)과 같이 내는 돈을 나누는 방법. 저장 전에 두 사람 몫과 남는 돈을 보인다 */
export function SalarySheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data, month, today, batch, toast } = useData();
  const pane = usePlanPane();
  const s = data.settings;
  const m = monthRow(data, month) ?? blankMonth(data, month);
  const [pay, setPay] = useState<Record<Person, number | null>>({ a: null, b: null });
  const [mode, setMode] = useState<Mode>(s.split_mode);
  const [always, setAlways] = useState(true);
  const [tried, setTried] = useState(false);
  const [base, setBase] = useState({ a: 0, b: 0, mode: s.split_mode });
  // 열 때만 채운다 — 다시 불러오거나 상대가 그 달을 고쳐도 적던 값이 되돌아가지 않게
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setPay({ a: m.income_a, b: m.income_b });
      setMode(s.split_mode);
      setBase({ a: m.income_a, b: m.income_b, mode: s.split_mode });
      setAlways(true);
      setTried(false);
    }
  }
  const errors = { a: amountError(pay.a, MAX_AMOUNT), b: amountError(pay.b, MAX_AMOUNT) };
  const changed = PEOPLE.filter((p) => (pay[p] ?? 0) !== base[p]);
  // 연 뒤 고친 칸만 — 그사이 상대가 바꾼 다른 칸을 연 때 값으로 되돌리지 않는다
  const income = Object.fromEntries(changed.map((p) => [`income_${p}`, pay[p] ?? 0]));
  const salary = Object.fromEntries(changed.map((p) => [`salary_${p}`, pay[p] ?? 0]));
  const dirty = changed.length > 0 || mode !== base.mode;

  const draft = draftOf(data, { settings: { ...s, split_mode: mode }, months: [{ ...m, ...income }] });
  const items = itemsOf(draft, month);
  const rA = ratioA(draft.settings, monthRow(draft, month), items);
  const pct = Math.round(rA * 100);
  // 이체와 같은 금액이 나오게 항목마다 나눠 더한다 (합계를 한 번에 나누면 원 반올림이 어긋난다)
  const shares = items.filter((i) => fundOf(i) === "joint").map((i) => split(i.amount, rA));
  const each: Record<Person, number> = { a: shares.reduce((t, x) => t + x.a, 0), b: shares.reduce((t, x) => t + x.b, 0) };
  const modes: { value: Mode; label: string }[] = [
    { value: "fixed", label: "정한 비율" },
    { value: "income", label: "월급 비율" },
    { value: "residual", label: "남는 돈 비율" },
  ];

  const save = async () => {
    const bad = PEOPLE.find((p) => errors[p]);
    if (bad) {
      setTried(true);
      document.getElementById(`pay-${bad}`)?.focus();
      return;
    }
    onOpenChange(false);
    if (!dirty) return;
    const forever = always && changed.length > 0;
    const saved = monthRow(data, month);
    // 월급날에 미리 만들어진 다음 달들 — 그 달만 다르게 정하지 않았으면(설정 월급 그대로면) 같이 바꾼다
    const later = !forever
      ? []
      : laterMonths(data, month, today).flatMap((x) => {
          const next = { ...(changed.includes("a") && x.income_a === s.salary_a ? { income_a: income.income_a } : {}), ...(changed.includes("b") && x.income_b === s.salary_b ? { income_b: income.income_b } : {}) };
          return Object.keys(next).length ? [{ table: "months" as const, op: "upsert" as const, rows: [{ id: x.id, rev: x.rev, ...next }] }] : [];
        });
    const ok = await batch([
      ...(forever || mode !== base.mode ? [upsertOp("settings", [{ ...s, ...(forever ? salary : {}), split_mode: mode }])] : []),
      ...(changed.length ? [saved ? { table: "months" as const, op: "upsert" as const, rows: [{ id: saved.id, rev: saved.rev, ...income }] } : upsertOp("months", [{ ...m, ...income }])] : []),
      ...later,
    ]);
    if (!ok) return;
    toast(!changed.length ? `같이 내는 돈을 ${modes.find((x) => x.value === mode)!.label}로 나눠요` : forever ? `${monthLabel(month)}부터 매달 이 월급으로 계산해요` : `${monthLabel(month)}만 바꿨어요 · 다음 달에는 원래 월급으로 돌아가요`);
  };

  return (
    <Sheet
      {...pane}
      open={open}
      onOpenChange={onOpenChange}
      page
      keep={dirty}
      className="planpage"
      title="월급과 나누기"
      footer={
        <Button size="lg" block onClick={save}>
          저장
        </Button>
      }
    >
      {PEOPLE.map((p) => (
        <section className="pl-block" key={p}>
          <h3>{nameOf(s, p)} 월급</h3>
          <div className="pl-group">
            <div className="pl-field">
              <Label htmlFor={`pay-${p}`}>금액 (실수령)</Label>
              <AmountInput id={`pay-${p}`} value={pay[p]} onChange={(v) => setPay((x) => ({ ...x, [p]: v }))} error={tried && errors[p] ? `pay-${p}-error` : undefined} />
              {tried && errors[p] && (
                <p className="help error" id={`pay-${p}-error`}>
                  {errors[p]}
                </p>
              )}
            </div>
            {/* 월급날·통장은 쉬는 날 규칙, 어느 달 월급인지와 함께 정해야 해서 설정에서 고친다 */}
            <Link className="pl-pair" href={`/settings/?s=people#a-${p}`}>
              <span className="k">월급날</span>
              <span className="v">
                {paydayOf(s, p)}일 · 이번에는 {monthDay(paydayDate(month, s, p))}
              </span>
              <Icon icon={ChevronRight} size={16} className="chev" />
            </Link>
            <Link className="pl-pair" href={`/settings/?s=people#a-${p}`}>
              <span className="k">들어오는 통장</span>
              <span className="v">{data.accounts.find((a) => a.id === salaryAccount(s, p))?.name ?? "정하지 않았어요"}</span>
              <Icon icon={ChevronRight} size={16} className="chev" />
            </Link>
          </div>
        </section>
      ))}
      {changed.length > 0 && (
        <section className="pl-block">
          <h3>바꾼 월급은 언제까지</h3>
          <Segmented
            label="월급 적용"
            value={always ? "always" : "month"}
            onChange={(v) => setAlways(v === "always")}
            options={[
              { value: "month", label: `${monthLabel(month)}만` },
              { value: "always", label: `${monthLabel(month)}부터 매달` },
            ]}
          />
        </section>
      )}
      <section className="pl-block">
        <h3>같이 내는 돈 나누기</h3>
        <Segmented label="같이 내는 돈 나누는 방법" value={mode} onChange={setMode} options={modes} />
        <p className="pl-note">
          {mode === "fixed" ? "늘 같은 비율로 나눠요." : mode === "income" ? "그달 월급만큼 나눠요." : "월급에서 각자 내는 개인 고정비와 저축을 빼고, 남는 돈만큼 나눠요."}
          {mode === "fixed" && (
            <>
              {" "}
              <Link href="/settings/?s=split">비율 바꾸기</Link>
            </>
          )}
        </p>
      </section>
      <Block>
        {PEOPLE.map((p) => (
          <div className="pl-pair" key={p}>
            <span className="k">
              <PersonMark owner={p} size={24} />
              {nameOf(s, p)} {p === "a" ? pct : 100 - pct}%
            </span>
            <span className="v">
              <Money value={each[p]} />
            </span>
          </div>
        ))}
      </Block>
      {dirty && !errors.a && !errors.b && <Left data={data} left={leftOf(draft, month)} />}
      {items.some((i) => i.funded_by || i.pair_id) && <p className="pl-note">누가 낼지 정했거나 직접 나눈 항목은 이 비율로 나누지 않아요. 비율로 나누는 돈은 {num(each.a + each.b)}원이에요.</p>}
    </Sheet>
  );
}
