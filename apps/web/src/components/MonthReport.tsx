"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { useData } from "@/lib/store";
import { nameOf } from "@/lib/calc";
import { summaryHref } from "@/lib/calendar";
import { categoryName, categoryVisual, spendingVisual } from "@/lib/categories";
import { monthLabel, num, shortDate } from "@/lib/format";
import { monthReport } from "@/lib/report";
import { Progress } from "./ds/Progress";
import { CategoryIcon, Money } from "./ui";
import { afterSheet } from "./ds/Layer";
import { Sheet } from "./ds/Sheet";
import { BreakableAmount } from "./ds/BreakableAmount";
import { ListRow } from "./ds/ListRow";

/**
 * 한 달 결산 한 장 (뱅크샐러드 머니리포트 참고) — 그달이 끝나면 홈 "10월이 끝났어요"의 돌아보기, 체크의 마무리에서 연다.
 * 쓴 돈과 지난달과의 차이 → 나간 돈 구성(고정비·공동 생활비·용돈·저축) → 가장 많이 쓴 분류·가장 큰 지출 → 생활비 결과.
 * 자세한 분류·기록은 달력 모아 보기(그달 기간)로 넘긴다.
 */
export function MonthReportSheet({ month, open, onOpenChange }: { month: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data } = useData();
  const router = useRouter();
  const s = data.settings;
  const r = useMemo(() => monthReport(data, month), [data, month]);
  const label = monthLabel(month);
  const diff = r.prevSpent === null ? null : r.spent - r.prevSpent;
  const out = r.parts.reduce((a, x) => a + x.amount, 0);
  const go = (href: string) => {
    afterSheet(() => router.push(href));
    onOpenChange(false);
  };
  const top = r.topCategory;
  const topName = top ? (categoryName(data.categories, top.categoryId) ?? (top.owner === "joint" ? "분류 없음" : `${nameOf(s, top.owner)} 용돈`)) : "";

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={`${label} 결산`}
    >
      <div className="report">
        <p className="hero-label">{label} 구매일 기준 기록</p>
        <p className="hero-amt">
          <BreakableAmount value={r.spent} unit={<small>원</small>} />
        </p>
        <p className="report-sub">
          {diff === null ? `기록 ${r.count}건` : diff === 0 ? "지난달과 같아요" : (
            <>
              지난달보다 <b>{num(Math.abs(diff))}원</b> {diff > 0 ? "더" : "덜"} 썼어요 · 기록 {r.count}건
            </>
          )}
        </p>
        <p className="report-sub">할부는 구매한 달에 전액을 표시해요.</p>

        {r.parts.length > 0 && (
          <>
            <h3 className="sum-h">이번 달 부담 {num(out)}원</h3>
            <p className="report-sub">할부는 이달 회차만, 고정비와 저축·투자는 확인한 금액만 포함해요.</p>
            <div className="rows">
              {r.parts.map((x) => (
                <ListRow
                  key={x.key}
                  variant="catrow"
                  trail={
                    <div className="r">
                      <Money value={x.amount} />
                      <div className="s">{Math.round((x.amount / Math.max(1, out)) * 100)}%</div>
                    </div>
                  }
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="t">{x.label}</div>
                    <Progress thin value={x.amount / Math.max(1, out)} label={`${x.label} ${num(x.amount)}원`} />
                  </div>
                </ListRow>
              ))}
            </div>
          </>
        )}

        {(r.pending.fixed > 0 || r.pending.saving > 0) && (
          <>
            <h3 className="sum-h">아직 확인하지 않은 계획</h3>
            <div className="rows">
              {r.pending.fixed > 0 && (
                <div className="row"><span>고정비</span><div className="r"><Money value={r.pending.fixed} /></div></div>
              )}
              {r.pending.saving > 0 && (
                <div className="row"><span>저축·투자</span><div className="r"><Money value={r.pending.saving} /></div></div>
              )}
            </div>
          </>
        )}

        {(top || r.biggest) && <h3 className="sum-h">눈에 띈 것</h3>}
        <div className="rows" style={{ ["--inset" as string]: "52px" }}>
          {top && (
            <ListRow
              lead={<CategoryIcon visual={top.categoryId ? categoryVisual(topName) : spendingVisual(data, { category_id: null, owner: top.owner })} />}
              trail={
                <div className="r">
                  <Money value={top.amount} />
                </div>
              }
            >
              <div style={{ minWidth: 0 }}>
                <div className="t">가장 많이 쓴 분류 · {topName}</div>
                <div className="s">{top.count}건 · 쓴 돈의 {Math.round((top.amount / Math.max(1, r.spent)) * 100)}%</div>
              </div>
            </ListRow>
          )}
          {r.biggest && (
            <ListRow
              lead={<CategoryIcon visual={spendingVisual(data, r.biggest)} />}
              trail={
                <div className="r">
                  <Money value={r.biggest.amount} />
                </div>
              }
            >
              <div style={{ minWidth: 0 }}>
                <div className="t">가장 큰 지출 · {r.biggest.memo || "지출"}</div>
                <div className="s">{`${shortDate(r.biggest.date)} · ${r.biggest.owner === "joint" ? "공동" : `${nameOf(s, r.biggest.owner)} 용돈`}`}</div>
              </div>
            </ListRow>
          )}
        </div>

        {r.living && (
          <>
            <h3 className="sum-h">공동 생활비 예산 결과</h3>
            <p className="report-living">
              예산 {num(r.living.budget)}원 중 {num(r.living.spent)}원 ·{" "}
              {r.living.left >= 0 ? <b className="pos">{num(r.living.left)}원 남겼어요</b> : <b className="neg">{num(-r.living.left)}원 넘었어요</b>}
            </p>
          </>
        )}

        <button type="button" className="link-btn" onClick={() => go(summaryHref({ from: r.period.start, to: r.period.last }))}>
          구매일 기준 기록 자세히 보기
        </button>
      </div>
    </Sheet>
  );
}
