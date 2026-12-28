"use client";

import { useState } from "react";
import { spendingVisual } from "@/lib/categories";
import { num } from "@/lib/format";
import { isOver, topUse, type UseRow } from "@/lib/ledger";
import { useData } from "@/lib/store";
import { Disclosure } from "./ds/Disclosure";
import { Progress } from "./ds/Progress";
import { useMorphFlip } from "./Morph";
import { CategoryIcon, Money } from "./ui";

/** 지난달 이맘때와의 차이를 말로 */
function changeText(change: number | null): string {
  if (change === null) return "지난달 기록 없음";
  if (change === 0) return "지난달과 같아요";
  return `지난달보다 ${num(Math.abs(change))}원 ${change > 0 ? "더" : "덜"}`;
}

/** 어디에 썼나요 — 줄을 누르면 아래 기록이 그것만 남는다. 많이 쓴 네 개와 예산을 넘은 것, 고른 것은 접지 않는다 */
export function UseList({ rows, compared, picked, onPick }: { rows: UseRow[]; compared: boolean; picked: string | null; onPick: (key: string | null) => void }) {
  const { data } = useData();
  const [open, setOpen] = useState(false);
  const flip = useMorphFlip();
  const top = new Set(topUse(rows).map((r) => r.key));
  const shown = open ? rows : rows.filter((r) => top.has(r.key) || r.key === picked);
  const rest = rows.length - rows.filter((r) => top.has(r.key) || r.key === picked).length;
  return (
    <>
      <ul className="lg-use">
        {shown.map((r) => (
          <li key={r.key}>
            <button type="button" aria-pressed={r.key === picked} onClick={() => onPick(r.key === picked ? null : r.key)}>
              <CategoryIcon visual={spendingVisual(data, { owner: r.owner, category_id: r.owner === "joint" && r.key !== "none" ? r.key : null })} />
              <span className="b">
                <span className="line">
                  <span className="t">{r.name}</span>
                  <Money value={r.spent} className={isOver(r) ? "neg" : ""} />
                </span>
                {r.budget > 0 && <Progress thin value={r.spent / r.budget} over={isOver(r)} />}
                <span className="line s">
                  <span>{compared ? changeText(r.change) : ""}</span>
                  <span>{r.budget > 0 ? (isOver(r) ? `예산 ${num(r.budget)}원보다 ${num(r.spent - r.budget)}원 더` : `예산 ${num(r.budget)}원`) : r.note ?? "예산 없음"}</span>
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {(rest > 0 || open) && (
        <Disclosure open={open} onToggle={() => flip(() => setOpen((v) => !v))}>
          {open ? "모두 펼쳤어요" : `${rest}개 더 있어요`}
        </Disclosure>
      )}
    </>
  );
}
