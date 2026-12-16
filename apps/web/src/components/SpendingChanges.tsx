"use client";

import { useEffect, useState } from "react";
import { addMonths, periodOf, type MonthSpending } from "@/lib/calc";
import { shortDate } from "@/lib/format";
import { spendingChanges } from "@/lib/ledger";
import { useData } from "@/lib/store";
import { SpendingDays } from "./SpendingDays";
import { Money } from "./ui";
import { EmptyState } from "./ds/EmptyState";
import { Card } from "./ds/Card";
import { ListRow } from "./ds/ListRow";

export function SpendingChanges({ current, previous }: { current: MonthSpending[]; previous: MonthSpending[] }) {
  const { data, month, today, loaded, error, loadSpendingsFrom } = useData();
  const cycleStart = data.settings.cycle_start;
  const start = periodOf(addMonths(month, -1), cycleStart).start;
  const [load, setLoad] = useState<{ start: string; ok: boolean } | null>(null);
  const [open, setOpen] = useState<{ month: string; id: string | null } | null>(null);
  const comparison = spendingChanges(month, cycleStart, today, current, previous);

  useEffect(() => {
    if (loaded !== "full") return;
    let active = true;
    void loadSpendingsFrom(start).then((ok) => {
      if (active) setLoad({ start, ok });
    });
    return () => { active = false; };
  }, [loaded, start, loadSpendingsFrom]);

  const ready = loaded === "full" && load?.start === start && load.ok;
  const failed = (load?.start === start && !load.ok) || (loaded !== "full" && Boolean(error));
  const range = ({ start, last }: { start: string; last: string }) => `${shortDate(start)}~${shortDate(last)}`;

  return (
    <section className="group" aria-labelledby="change-h">
      <div className="group-head">
        <h2 id="change-h">지난달보다 어디에 더 썼을까요?</h2>
      </div>
      <Card>
        {!comparison ? (
          <EmptyState title="선택한 기간이 아직 시작되지 않았어요" />
        ) : failed ? (
          <EmptyState title="비교할 기록을 불러오지 못했어요" />
        ) : !ready ? (
          <p className="s" role="status">비교할 기록을 불러오고 있어요.</p>
        ) : !comparison.hasPrevious ? (
          <EmptyState title="지난달 같은 기간에 기록이 없어 비교할 수 없어요" />
        ) : (
          <>
            <p className="s">
              {range(comparison.currentRange)}와 {range(comparison.previousRange)} 비교 · 가계부 전체 지출 · 할부는 월 부담액
            </p>
            {comparison.categories.length === 0 ? (
              <EmptyState title="금액이 달라진 분류가 없어요" />
            ) : (
              <div className="rows">
                {comparison.categories.map((category) => {
                  const expanded = open?.month === month && open.id === category.id;
                  const name = data.categories.find((item) => item.id === category.id)?.name ?? "미분류";
                  return (
                    <div key={category.id ?? "none"}>
                      <ListRow
                        aria-expanded={expanded}
                        onClick={() => setOpen(expanded ? null : { month, id: category.id })}
                        trail={
                          <div className="r">
                            <Money value={category.change} sign />
                            <div className="s">{expanded ? "거래 접기" : "거래 보기"}</div>
                          </div>
                        }
                      >
                        <span className="t">{name}</span>
                      </ListRow>
                      {expanded && (
                        <>
                          <h3 className="sum-h">선택 기간 {range(comparison.currentRange)} · <Money value={category.currentAmount} /></h3>
                          {category.current.length ? <SpendingDays rows={category.current} showYear /> : <p className="s">기록 없음</p>}
                          <h3 className="sum-h">지난달 {range(comparison.previousRange)} · <Money value={category.previousAmount} /></h3>
                          {category.previous.length ? <SpendingDays rows={category.previous} showYear /> : <p className="s">기록 없음</p>}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </Card>
    </section>
  );
}
