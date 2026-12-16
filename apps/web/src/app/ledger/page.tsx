"use client";

import Link from "next/link";
import { useData } from "@/lib/store";
import { addMonths, allowanceStatus, categoryUse, currentMonth, groupTotals, itemsOf, livingStatus, nameOf, other, periodOf, spendingsIn } from "@/lib/calc";
import { monthName, num, shortDate } from "@/lib/format";
import { MonthHeader } from "@/components/MonthHeader";
import { CategoryIcon, Money } from "@/components/ui";
import { EmptyState } from "@/components/ds/EmptyState";
import { DailyBars } from "@/components/DailyBars";
import { Progress } from "@/components/ds/Progress";
import { SpendCurve } from "@/components/SpendCurve";
import { StatTiles } from "@/components/StatTiles";
import { SpendingDays } from "@/components/SpendingDays";
import { categoryVisual } from "@/lib/categories";
import { usePrimaryAction, useSheets } from "@/components/Shell";
import { Arrange, Slot } from "@/components/Arrange";
import { QuickRecord } from "@/components/QuickRecord";
import { SpendingChanges } from "@/components/SpendingChanges";

/** 가계부에서 옮길 수 있는 카드와 처음 순서 (폰) */
const LEDGER_CARDS = ["curve", "cat", "change", "stat", "list"];
import { useRevealOnce } from "@/components/reveal";
import { Card } from "@/components/ds/Card";
import { ListRow } from "@/components/ds/ListRow";

/** 가계부 탭은 이번 달 요약만 — 날짜별 전체 목록과 필터는 모든 기록(/ledger/all/)에 둔다. 용돈은 홈, 두 사람 정산은 체크에 있다 */
export default function LedgerPage() {
  const { data, month, today, me } = useData();
  const which = monthName(month, currentMonth(data.settings.cycle_start, today));
  const s = data.settings;
  const { openSpending } = useSheets();
  usePrimaryAction("지출 기록", "spending", () => openSpending());
  const catsGrown = useRevealOnce("cats");

  const all = spendingsIn(data, month);
  const previous = spendingsIn(data, addMonths(month, -1));
  const reviewCount = all.filter((r) => r.review?.length).length;
  const living = livingStatus(data, month, today);
  // 용돈은 내 것을 앞에 (내 한 달 기준 기간), 상대는 쓴 돈만 한 줄
  const mine = allowanceStatus(data, month, me, today);
  const theirs = allowanceStatus(data, month, other(me), today);
  const cats = categoryUse(data, month);
  const maxCat = Math.max(1, ...cats.map((c) => Math.max(c.budget, c.spent)));

  return (
    <>
      <MonthHeader name="가계부" />
      <QuickRecord />
      {/* 폰에서는 카드를 꾹 눌러 옮긴다 */}
      <Arrange page="ledger" defaults={LEDGER_CARDS}>
        <div className="col span-7">
        <Slot k="curve">
          <SpendCurve
            month={month}
            prevMonth={addMonths(month, -1)}
            cycleStart={s.cycle_start}
            today={today}
            rows={all}
            prevRows={previous}
            daily={<DailyBars rows={all} month={month} cycleStart={s.cycle_start} today={today} />}
            buckets={[
              { key: "living", name: "공동 생활비", budget: living.budget, spent: living.spent },
              {
                key: "allowance",
                name: `${nameOf(s, me)} 용돈`,
                budget: mine.budget,
                spent: mine.spent,
                note: [mine.own ? `${shortDate(mine.period.start)}~${shortDate(mine.period.last)}` : "", `${nameOf(s, other(me))} ${num(theirs.spent)}원 씀`].filter(Boolean).join(" · "),
              },
            ]}
          />
        </Slot>
        <Slot k="list">
          <section className="group" aria-labelledby="list-h">
            <div className="group-head">
              <h2 id="list-h">최근 기록</h2>
              {reviewCount > 0 && (
                <Link className="aside" href="/ledger/all/?from=ledger&review=1">
                  확인 필요 {reviewCount}건
                </Link>
              )}
              <Link className="more-row" href="/ledger/all/?from=ledger&search=1">
                전체 기간 검색
              </Link>
            </div>
            <Card>
              {all.length === 0 ? (
                <EmptyState title={`${which} 기록이 아직 없어요`} body="쓴 돈을 적으면 누적 그래프와 분류별 예산이 함께 채워져요." action="지출 기록하기" onAction={() => openSpending()} />
              ) : (
                <>
                  <SpendingDays rows={all} limit={5} />
                  <Link className="more-row" href="/ledger/all/?from=ledger">
                    모든 기록 <b>{all.length}건</b> 보기
                  </Link>
                </>
              )}
            </Card>
          </section>
        </Slot>
        </div>

        <div className="col span-5">
          <Slot k="cat">
            <section className="group" aria-labelledby="cat-h">
              <div className="group-head">
                <h2 id="cat-h">분류별 공동 생활비</h2>
                <span className="aside keytick">예산</span>
              </div>
              <Card>
              <div className={`rows ${catsGrown ? "" : "flat"}`} style={{ ["--inset" as string]: "44px" }}>
                {cats.map((c) => (
                  <ListRow
                    key={c.id ?? "none"}
                    style={{ minHeight: 60 }}
                    variant="catrow"
                    lead={<CategoryIcon visual={categoryVisual(c.id ? c.name : null)} size="sm" />}
                    trail={
                      <div className="r">
                        <Money value={c.spent} className={c.budget > 0 && c.spent > c.budget ? "neg" : ""} />
                        <div className="s">{c.budget > 0 ? `/ ${num(c.budget)}` : "예산 없음"}</div>
                      </div>
                    }
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="t">{c.name}</div>
                      <Progress
                        thin
                        value={c.spent / maxCat}
                        over={c.budget > 0 && c.spent > c.budget}
                        mile={c.budget > 0 ? c.budget / maxCat : null}
                        label={`${c.name} ${num(c.spent)}원${c.budget > 0 ? ` / 예산 ${num(c.budget)}원` : ""}`}
                      />
                    </div>
                  </ListRow>
                ))}
              </div>
              </Card>
            </section>
          </Slot>

          <Slot k="change">
            <SpendingChanges current={all} previous={previous} />
          </Slot>

          <Slot k="stat">
            <section className="group" aria-labelledby="stat-h">
              <div className="group-head">
                <h2 id="stat-h">{which} 기록</h2>
              </div>
              <StatTiles rows={all} period={periodOf(month, s.cycle_start)} today={today} saving={groupTotals(itemsOf(data, month)).saving} />
            </section>
          </Slot>
        </div>
      </Arrange>
    </>
  );
}
