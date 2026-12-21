import Link from "next/link";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { installmentsOf, nameOf, sum, type MonthSpending } from "@/lib/calc";
import { spendingVisual } from "@/lib/categories";
import { monthLabel, shortDate } from "@/lib/format";
import { isFresh } from "@/lib/fresh";
import { useData } from "@/lib/store";
import { PAY_KIND_LABEL, type Person, type Spending } from "@/lib/types";
import { useSheets } from "./Shell";
import { CategoryIcon, Money } from "./ui";
import { EmptyState } from "./ds/EmptyState";
import { Icon } from "./ds/Icon";
import { ListRow } from "./ds/ListRow";
import { PersonMark } from "./ds/PersonMark";
import { Sheet } from "./ds/Sheet";
import { Tag } from "./ds/Tag";

const total = (rows: Spending[]) => sum(rows, (x) => x.amount);

function RecordRow({ row, recent, detail }: { row: MonthSpending; recent?: boolean; detail?: boolean }) {
  const { data } = useData();
  const { openSpending } = useSheets();
  const bucket = row.owner === "joint" ? "공동 생활비" : `${nameOf(data.settings, row.owner)} 용돈`;
  const category = data.categories.find((x) => x.id === row.category_id)?.name;
  const method = PAY_KIND_LABEL[row.pay_kind];
  const account = data.accounts.find((a) => a.id === row.account_id)?.name;
  const months = installmentsOf(row);
  const installment = row.inst ? `할부 ${row.inst.no}/${row.inst.of}` : months > 1 ? `${months}개월 할부` : "";
  const sub = [recent && shortDate(row.date), bucket, method, (detail || recent) && account, detail && category, installment].filter(Boolean).join(" · ");
  return (
    <ListRow
      className={isFresh(row) ? "fresh" : ""}
      onClick={(e) => {
        e.currentTarget.focus({ preventScroll: true });
        openSpending(row);
      }}
      lead={<CategoryIcon visual={spendingVisual(data, row)} />}
      trail={<div className="r"><Money value={-row.amount} />{Boolean(row.review?.length) && <div><Tag tone="warning">확인 필요</Tag></div>}</div>}>
      <div style={{ minWidth: 0 }}>
        <div className="t">{row.memo || category || bucket}</div>
        <div className="s wrap">{sub}</div>
      </div>
    </ListRow>
  );
}

export function TodayRecords({ rows }: { rows: Spending[] }) {
  const { data, today, me } = useData();
  const [filter, setFilter] = useState<Person | "all" | null>(null);
  const people: Person[] = [me, me === "a" ? "b" : "a"];
  const groups = people.map((person) => ({
    person, name: nameOf(data.settings, person), items: rows.filter((x) => x.paid_by === person),
  }));
  const selected = groups.filter((g) => filter === "all" || filter === g.person);
  const visible = filter === "all" ? rows : selected[0]?.items ?? [];
  return (
    <section aria-labelledby="today-h">
      <div className="group-head">
        <h2 id="today-h">오늘 쓴 돈 <small>{Number(today.slice(5, 7))}월 {Number(today.slice(8))}일</small></h2>
        <button type="button" className="aside day-sum" aria-haspopup="dialog" onClick={() => setFilter("all")}>
          <span className="sr-only">오늘 전체 </span><Money value={total(rows)} />
        </button>
      </div>
      {groups.map(({ person, name, items }) => (
        <div className="payer" data-focus-group="" key={person}>
          <button type="button" className="payer-head" data-focus-title="" aria-haspopup="dialog" onClick={() => setFilter(person)}>
            <PersonMark owner={person} size={24} /><span>{name}</span>
            <Money value={total(items)} /><Icon icon={ChevronRight} size={16} />
          </button>
          <div className="rows">
            {items.slice(0, 2).map((row) => <RecordRow key={row.id} row={row} />)}
          </div>
          {items.length > 2 && (
            <button type="button" className="payer-more" onClick={() => setFilter(person)}>
              외 {items.length - 2}건 · <Money value={total(items.slice(2))} /> <Icon icon={ChevronRight} size={14} />
            </button>
          )}
        </div>
      ))}
      {!rows.length && <p className="home-note">지출을 기록하면 여기에 보여요.</p>}
      <Sheet open={filter !== null} keep={false} onOpenChange={() => setFilter(null)} title="오늘 쓴 돈">
        <p className="home-note">{shortDate(today)} · 결제자 기준으로 할부도 원금 전체를 더해요.</p>
        {filter && <div className="home-pair main-amount">
          {visible.length}건
          <Money value={total(visible)} />
        </div>}
        {selected.map(({ person, name, items }) => (
          <div key={person} className="field" data-focus-group="">
            <h3 className="payer-head" data-focus-title="" tabIndex={-1}><PersonMark owner={person} size={24} /><span>{name}</span><Money value={total(items)} /></h3>
            <div className="rows">
              {items.map((row) => <RecordRow key={row.id} row={row} detail />)}
            </div>
            {!items.length && <p className="empty">오늘 기록한 지출이 없어요.</p>}
          </div>
        ))}
      </Sheet>
    </section>
  );
}

export function RecentRecords({ rows, current }: { rows: MonthSpending[]; current: boolean }) {
  const { month } = useData();
  const { openSpending } = useSheets();
  const label = monthLabel(month);
  return (
    <section aria-labelledby="recent-h" data-focus-group="">
      <div className="group-head">
        <h2 id="recent-h">{current ? "이전 기록" : `${label} 최근 기록`}</h2>
        <Link className="aside" data-focus-title="" href="/ledger/all/?from=home">{label} 전체</Link>
      </div>
      {rows.length ? (
        <div className="rows">{rows.map((row) => <RecordRow key={row.id} row={row} recent />)}</div>
      ) : (
        <EmptyState title={current ? "이전 기록이 없어요" : `${label} 기록이 없어요`} body="쓴 돈을 적으면 최근 것부터 보여요." action="지출 기록하기" onAction={() => openSpending()} />
      )}
    </section>
  );
}
