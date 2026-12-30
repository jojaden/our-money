"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { Data, Owner, PayKind, Spending, WeddingPayment } from "@/lib/types";
import { settledShifts, type Range, type WeddingLine } from "@/lib/wedding";
import { nameOf, type Settlement } from "@/lib/calc";
import { monthDay, monthLabel, num, numKo } from "@/lib/format";
import { Money } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";

/** 결혼 준비는 해를 넘기는 일이 많다 — 올해가 아니면 연도까지 */
export const dayText = (day: string, today: string) => (day.slice(0, 4) === today.slice(0, 4) ? monthDay(day) : `${day.slice(0, 4)}년 ${monthDay(day)}`);

export const KIND_LABEL: Record<PayKind, string> = { card: "카드", transfer: "이체", cash: "현금" };

export const payerName = (data: Data, p: Owner) => (p === "joint" ? "같이" : nameOf(data.settings, p));

export const rangeText = (r: Range) => (r.min === r.max ? `${num(r.max)}원` : r.min === 0 ? `최대 ${numKo(r.max)}원` : `${numKo(r.min)}~${numKo(r.max)}원`);

/** 한 번 더 나눠 낼 때의 이름 */
export function nextName(rows: WeddingPayment[]): string {
  const used = rows.filter((r) => r.amount !== null).map((r) => r.name);
  if (!used.length) return "계약금";
  for (let n = 1; ; n++) {
    const name = n === 1 ? "중도금" : `중도금 ${n}`;
    if (!used.includes(name)) return name;
  }
}

/** 물음을 띄운 클릭(first 는 그 timeStamp)에 바로 이어진 클릭 — 두 번 누르기가 아직 못 읽은 물음에 답하지 않게 */
export const doubleTap = (first: number, e: { timeStamp: number }) => e.timeStamp - first < 500;

/** 정해진 금액은 원 단위 그대로, 범위는 줄인 표기로(줄여도 정확한 값이다) */
export function RangeMoney({ value, className = "", animate, rest = false }: { value: Range; className?: string; animate?: boolean; /** 일부를 내고 남은 돈 */ rest?: boolean }) {
  if (rest)
    return (
      <span className="money wd-rest">
        <small>남은 </small>
        <RangeMoney value={value} className={className} animate={animate} />
      </span>
    );
  if (value.min === value.max) return <Money value={value.max} className={className} animate={animate} />;
  return (
    <span className={`money wd-range ${className}`}>
      {value.min === 0 ? (
        <>최대 </>
      ) : (
        <>
          <span className="nb">{numKo(value.min)}</span>
          <span aria-hidden="true">~</span>
          <span className="sr-only">에서 </span>
          <wbr />
        </>
      )}
      <span className="nb">
        {numKo(value.max)}
        <span className="unit">원</span>
      </span>
    </span>
  );
}

/** 낸 줄 아래 글 — "3월 2일 · 현빈 · 카드" */
export const paidText = (data: Data, l: WeddingLine, today: string) =>
  [dayText(l.payment.paid_on!, today), l.payment.paid_by && payerName(data, l.payment.paid_by), l.payment.pay_kind && KIND_LABEL[l.payment.pay_kind]].filter(Boolean).join(" · ");

/** 그사이 같은 금액이 낸 것으로 적혔을 때 묻는 글 */
export const sameText = (data: Data, name: string, p: WeddingPayment, today: string) =>
  `그사이 ${name}에 ${num(p.paid_amount!)}원을 낸 것이 적혔어요 (${[p.name, p.paid_by && payerName(data, p.paid_by), dayText(p.paid_on!, today)].filter(Boolean).join(" · ")}).`;

/** 옮기면 이미 끝낸 정산이 바뀐다는 글. 바뀌지 않으면 null */
export function settleNote(data: Data, s: Spending): string | null {
  const shifts = settledShifts(data, s);
  if (!shifts.length) return null;
  const head = `${shifts.map((x) => monthLabel(x.month)).join(", ")} 정산은 이미 끝냈어요. 옮기면 정산할 돈이`;
  if (shifts.length > 1) return `${head} 바뀌어요.`;
  const { before, after } = shifts[0];
  const flip = before?.amount && after?.amount && before.from !== after.from;
  const text = (x: Settlement | null) => `${flip ? `${nameOf(data.settings, x!.from)} → ${nameOf(data.settings, x!.to)} ` : ""}${num(x?.amount ?? 0)}원`;
  return `${head} ${text(before)}에서 ${text(after)}으로 바뀌어요.`;
}

/** 이름 — 고르는 값 한 줄 (기본 고르기 창을 연다) */
export function PickRow({ id, label, value, onChange, children }: { id: string; label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <label className="pl-pair" htmlFor={id}>
      <span className="k">{label}</span>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
      <Icon icon={ChevronDown} size={16} className="chev" />
    </label>
  );
}
