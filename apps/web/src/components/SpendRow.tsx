"use client";

import { useData } from "@/lib/store";
import type { Spending } from "@/lib/types";
import { nameOf, type MonthSpending } from "@/lib/calc";
import { spendingVisual } from "@/lib/categories";
import { isFresh } from "@/lib/fresh";
import { CategoryIcon, Money } from "./ui";
import { useSheets } from "./Shell";
import { ListRow } from "./ds/ListRow";
import { PersonMark } from "./ds/PersonMark";
import { Tag } from "./ds/Tag";

/** 비용이 어디서 빠지나 — 공동 지출은 공동 생활비, 개인 지출은 그 사람 용돈 */
export function bucketOf(settings: Parameters<typeof nameOf>[0], owner: Spending["owner"]) {
  return owner === "joint" ? "공동 생활비" : `${nameOf(settings, owner)} 용돈`;
}

/**
 * 지출 한 줄(홈 최근 기록·오늘 쓴 돈 시트): 항목 · 결제한 사람 · 비용 귀속 · 부호 있는 금액.
 * 결제한 사람(paid_by)과 비용 귀속(owner)은 다를 수 있어 둘을 따로 적는다. 누르면 그 지출을 고치는 시트.
 */
export function SpendRow({ r }: { r: MonthSpending }) {
  const { data } = useData();
  const { openSpending } = useSheets();
  const s = data.settings;
  const cat = data.categories.find((c) => c.id === r.category_id)?.name;
  return (
    <ListRow
      onClick={() => openSpending(r)}
      className={isFresh(r) ? "fresh" : ""}
      lead={<CategoryIcon visual={spendingVisual(data, r)} />}
      trail={
        <div className="r">
          <Money value={-r.amount} />
          {r.review?.length ? (
            <div style={{ marginTop: 2 }}>
              <Tag tone="warning">확인 필요</Tag>
            </div>
          ) : (
            <div className="s">
              {Number(r.date.slice(5, 7))}/{Number(r.date.slice(8))}
            </div>
          )}
        </div>
      }
    >
      <div style={{ minWidth: 0 }}>
        <div className="t">{r.memo || cat || bucketOf(s, r.owner)}</div>
        <div className="s who-line">
          <PersonMark owner={r.paid_by} size={16} />
          {nameOf(s, r.paid_by)} · {bucketOf(s, r.owner)}
          {r.inst ? ` · 할부 ${r.inst.no}/${r.inst.of}` : ""}
        </div>
      </div>
    </ListRow>
  );
}
