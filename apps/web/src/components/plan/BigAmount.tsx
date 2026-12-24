"use client";

import type { CSSProperties, ReactNode } from "react";
import { num } from "@/lib/format";
import { AmountInput } from "@/components/ds/AmountInput";

/** 화면 맨 위에 크게 적는 금액 */
export function BigAmount({ id, value, onChange, error, children }: { id: string; value: number | null; onChange: (v: number | null) => void; error?: string | null; children?: ReactNode }) {
  const n = value ?? 0;
  return (
    <div className="pl-big">
      <label className="amt" style={{ "--digits": Math.max(String(n).length, 1), "--commas": num(n).split(",").length - 1 } as CSSProperties}>
        <span className="sr-only">금액</span>
        <AmountInput bare id={id} className="pl-amt" placeholder="0" value={value} onChange={onChange} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : undefined} />
        <span aria-hidden>원</span>
      </label>
      {children && <p className="s">{children}</p>}
      {error && (
        <p className="help error" id={`${id}-err`}>
          {error}
        </p>
      )}
    </div>
  );
}
