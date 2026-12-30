"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { Data, Owner, PayKind, WeddingPayment } from "@/lib/types";
import type { Range, WeddingLine } from "@/lib/wedding";
import { nameOf } from "@/lib/calc";
import { monthDay, num, numKo } from "@/lib/format";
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
