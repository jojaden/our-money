"use client";

import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import type { Spending } from "@/lib/types";
import { useData } from "@/lib/store";
import { currentMonth } from "@/lib/calc";
import { categoryVisual, presetsOf, type Preset } from "@/lib/categories";
import { num } from "@/lib/format";
import { haptic } from "@/lib/native";
import { CategoryIcon } from "./ui";
import { newId } from "./SpendingSheet";
import { useReceipt } from "./Receipt";

/**
 * 가계부 맨 위 "자주 쓰는 지출" — 누르면 시트 없이 오늘 날짜로 바로 적고, 영수증 토스트의 "되돌리기"로 지운다.
 * 두 번 이상 쓴 것만 보인다(한 번 쓴 것은 시트의 목록에서). 이번 달을 볼 때만.
 */
export function QuickRecord() {
  const { data, me, today, month, upsert } = useData();
  const receipt = useReceipt();
  const presets = useMemo(() => presetsOf(data, today).filter((p) => p.count >= 2 && p.amount > 0), [data, today]);
  const [just, setJust] = useState<string | null>(null);
  useEffect(() => {
    if (!just) return;
    const t = window.setTimeout(() => setJust(null), 1100);
    return () => window.clearTimeout(t);
  }, [just]);
  if (presets.length === 0 || month !== currentMonth(data.settings.cycle_start, today)) return null;

  const record = async (p: Preset) => {
    // 같은 칸의 ✓ 가 떠 있는 동안 또 눌러도 한 건만 적는다
    if (just === p.memo) return;
    haptic(14);
    setJust(p.memo);
    const acc = p.account_id ? data.accounts.find((a) => a.id === p.account_id) : null;
    // 시트의 자주 쓰는 지출과 같은 규칙: 상대 용돈으로 쓴 기록이었으면 내 용돈으로
    const row: Spending = {
      id: newId(),
      date: today,
      amount: p.amount,
      category_id: p.category_id,
      pay_kind: p.pay_kind,
      account_id: acc?.id ?? null,
      owner: p.owner === "joint" ? "joint" : me,
      paid_by: acc && acc.owner !== "joint" ? acc.owner : me,
      memo: p.memo,
      created_at: new Date().toISOString(),
      installment_months: 1,
      source: "preset",
    };
    if (await upsert("spendings", [row])) receipt(data, row);
    else setJust(null);
  };

  return (
    <section className="group quick-record" aria-labelledby="quick-h">
      <div className="group-head">
        <h2 id="quick-h">자주 쓰는 지출</h2>
        <span className="aside">누르면 바로 기록돼요</span>
      </div>
      <div className="presets">
        {presets.map((p) => {
          const cat = data.categories.find((c) => c.id === p.category_id);
          return (
            <button key={p.memo} type="button" className="preset" aria-label={`${p.memo} ${num(p.amount)}원 바로 기록`} onClick={() => void record(p)}>
              {just === p.memo ? (
                // 같은 크기의 원 안에 ✓ — 칸 폭이 변해 옆 칸이 밀리지 않게
                <span className="cat sm" style={{ background: "var(--accent-soft)", color: "var(--text)" }} aria-hidden="true">
                  <Check />
                </span>
              ) : (
                <CategoryIcon visual={categoryVisual(cat?.name)} size="sm" />
              )}
              <span>
                <span className="t" style={{ display: "block" }}>
                  {p.memo}
                </span>
                <span className="s" style={{ display: "block" }}>
                  {num(p.amount)}원
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
