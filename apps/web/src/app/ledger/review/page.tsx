"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/ds/EmptyState";
import { Icon } from "@/components/ds/Icon";
import { ListRow } from "@/components/ds/ListRow";
import { MonthHeader } from "@/components/MonthHeader";
import { usePreviousReady } from "@/components/previous";
import { usePrimaryAction, useSheets } from "@/components/Shell";
import { CategoryIcon, Money } from "@/components/ui";
import { addMonths, periodOf, spendingsIn, sum } from "@/lib/calc";
import { spendingVisual } from "@/lib/categories";
import { dayLabel, eul, monthDay, monthLabel, num } from "@/lib/format";
import { ledgerUse, lookBack, type UseRow } from "@/lib/ledger";
import { leaveDetail } from "@/lib/navigationMotion";
import { useData } from "@/lib/store";

const moreOrLess = (r: UseRow) => `${num(Math.abs(r.change!))}원 ${r.change! > 0 ? "더" : "덜"}`;

function Row({ href, lead, title, sub, amount }: { href: string; lead: ReactNode; title: string; sub: string; amount?: number }) {
  return (
    <ListRow href={href} lead={lead} trail={<div className="r lg-go">{amount !== undefined && <Money value={amount} />}<Icon icon={ChevronRight} /></div>}>
      <div>
        <div className="t">{title}</div>
        <div className="s wrap">{sub}</div>
      </div>
    </ListRow>
  );
}

/** 돌아보기 — 이번 달에 달라진 것 하나를 먼저 말하고, 줄마다 그 기록으로 이어진다 */
export default function LookBackPage() {
  const { data, month, today } = useData();
  const router = useRouter();
  const { openSpending } = useSheets();
  usePrimaryAction("지출 기록", "spending", () => openSpending());
  const cycle = data.settings.cycle_start;
  const previousMonth = addMonths(month, -1);
  const compare = usePreviousReady(periodOf(previousMonth, cycle).start);
  const period = periodOf(month, cycle);
  const rows = spendingsIn(data, month);
  const back = lookBack(data, month, today, rows, compare === "ready" ? ledgerUse(data, month, today, rows, spendingsIn(data, previousMonth)) : []);
  const { most, opposite, peak, often, saving } = back;
  const lineIcon = (r: UseRow) => <CategoryIcon visual={spendingVisual(data, { owner: r.owner, category_id: r.owner === "joint" && r.key !== "none" ? r.key : null })} />;
  const lineHref = (r: UseRow) => `/ledger/?cat=${encodeURIComponent(r.key)}`;

  return (
    <div className="lg lg-review-page">
      <MonthHeader
        name="돌아보기"
        back={
          <button type="button" className="back-btn" onClick={() => leaveDetail(router, "/ledger/")}>
            <Icon icon={ChevronLeft} />
            가계부
          </button>
        }
      />
      {rows.length === 0 ? (
        <EmptyState title={`${monthLabel(month)}에는 돌아볼 기록이 없어요`} body="쓴 돈을 적으면 지난달과 달라진 것을 여기서 볼 수 있어요." action="지출 기록하기" onAction={() => openSpending()} />
      ) : (
        <>
          <section aria-labelledby="look-h">
            <p className="lg-look-k">{monthLabel(month)} 돌아보기 · {monthDay(today < period.last ? today : period.last)}까지</p>
            <h2 id="look-h" className="lg-look">
              {most ? <Link href={lineHref(most)}>{eul(most.name)} 지난달보다 <span className="nowrap">{moreOrLess(most)}</span> 썼어요</Link> : <><span className="nowrap">{num(sum(rows, (r) => r.amount))}원</span> 썼어요</>}
            </h2>
            {!most && (
              <p className="lg-budget">
                {compare === "loading" ? "지난달 기록을 불러오고 있어요" : compare === "failed" ? "지난달 기록을 불러오지 못해 비교하지 못했어요" : "지난달과 견줄 기록이 없어요"}
              </p>
            )}
          </section>

          {(opposite || peak || often) && (
            <section className="lg-group" aria-labelledby="look-spent-h">
              <div className="group-head"><h2 id="look-spent-h">쓴 돈에서 눈에 띈 것</h2></div>
              <div className="rows">
                {opposite && <Row href={lineHref(opposite)} lead={lineIcon(opposite)} title={opposite.name} sub={`지난달보다 ${moreOrLess(opposite)}`} amount={opposite.spent} />}
                {peak && <Row href={`/ledger/?day=${peak.date}`} lead={<CategoryIcon visual={spendingVisual(data, peak.top)} />} title="가장 많이 쓴 날" sub={[dayLabel(peak.date, today), peak.top.memo.trim()].filter(Boolean).join(" · ")} amount={peak.amount} />}
                {often && <Row href={`/ledger/all/?like=${encodeURIComponent(often.first.id)}&from=review`} lead={<CategoryIcon visual={spendingVisual(data, often.first)} />} title="자주 간 곳" sub={`${often.first.memo.trim()} ${often.count}번`} amount={often.amount} />}
              </div>
            </section>
          )}

          <section className="lg-group" aria-labelledby="look-kept-h">
            <div className="group-head"><h2 id="look-kept-h">쓰지 않은 돈</h2></div>
            <div className="rows">
              <Row href="/ledger/?view=daily" lead={<span className="cat lg-count" aria-hidden="true">{back.quiet}</span>} title="돈을 쓰지 않은 날" sub={`${today <= period.last ? "지금까지 " : ""}${back.days}일 가운데 ${back.quiet}일`} />
              {saving.planned > 0 && <Row href="/check/" lead={<span className="cat lg-kept" aria-hidden="true"><Icon icon={Check} /></span>} title="저축" sub={`${num(saving.planned)}원 가운데 보낸 돈`} amount={saving.sent} />}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
