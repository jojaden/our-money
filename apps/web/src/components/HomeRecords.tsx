import Link from "next/link";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { installmentsOf, nameOf, sum, type MonthSpending } from "@/lib/calc";
import { spendingVisual } from "@/lib/categories";
import { monthDay, monthLabel, shortDate, weekday } from "@/lib/format";
import { isFresh, justArrived } from "@/lib/fresh";
import { dayRecords } from "@/lib/home";
import { announcesSpend, usePartnerPing } from "@/lib/partner";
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

function RecordRow({ row, recent, detail, payer, pane }: { row: MonthSpending; recent?: boolean; detail?: boolean; payer?: boolean; /** 오른쪽 열의 줄 — 넓은 화면에서는 그 열 안에 연다 */ pane?: boolean }) {
  const { data, me } = useData();
  const { openSpending } = useSheets();
  const ping = usePartnerPing();
  // 처음 그릴 때 한 번만 정한다 — 이미 보이던 줄은 나중에 도착 표시가 생겨도 움직이지 않는다
  const [arriving, setArriving] = useState(() => justArrived(row.id) && announcesSpend(row, me, ping));
  const theirs = Boolean(row.created_by) && row.created_by !== me;
  const bucket = row.owner === "joint" ? "공동 생활비" : `${nameOf(data.settings, row.owner)} 용돈`;
  const category = data.categories.find((x) => x.id === row.category_id)?.name;
  const method = PAY_KIND_LABEL[row.pay_kind];
  const account = data.accounts.find((a) => a.id === row.account_id)?.name;
  const months = installmentsOf(row);
  const installment = row.inst ? `할부 ${row.inst.no}/${row.inst.of}` : months > 1 ? `${months}개월 할부` : "";
  const sub = [recent && shortDate(row.date), bucket, method, (detail || recent) && account, detail && category, installment].filter(Boolean).join(" · ");
  return (
    <ListRow
      data-row={row.id}
      className={arriving ? "arrive" : !theirs && isFresh(row) ? "fresh" : ""}
      onAnimationEnd={() => setArriving(false)}
      onClick={(e) => {
        e.currentTarget.focus({ preventScroll: true });
        openSpending(row, undefined, { pane });
      }}
      lead={<CategoryIcon visual={spendingVisual(data, row)} />}
      trail={<div className="r"><Money value={-row.amount} />{Boolean(row.review?.length) && <div><Tag tone="warning">확인 필요</Tag></div>}</div>}>
      <div style={{ minWidth: 0 }}>
        <div className="t">{row.memo || category || bucket}</div>
        <div className="s wrap">{payer && <PersonMark owner={row.paid_by} size={16} label={`${nameOf(data.settings, row.paid_by)} 결제`} />}{sub}</div>
      </div>
    </ListRow>
  );
}

const DAY_ROWS = 5;

/** 고른 날에 결제한 것 — 합계, 결제자별 금액, 거래. 할부는 산 날에 원금 전체를 센다 */
export function DayRecords({ date }: { date: string }) {
  const { data, today, me } = useData();
  const [filter, setFilter] = useState<Person | "all" | null>(null);
  const rows = dayRecords(data, date);
  const people: Person[] = [me, me === "a" ? "b" : "a"];
  const groups = people
    .map((person) => ({ person, name: nameOf(data.settings, person), items: rows.filter((x) => x.paid_by === person) }))
    .filter((g) => g.items.length);
  const selected = groups.filter((g) => filter === "all" || filter === g.person);
  const visible = selected.flatMap((g) => g.items);
  const isToday = date === today;
  return (
    <section aria-labelledby="day-h" data-focus-group="">
      <div className="group-head">
        <h2 id="day-h" data-focus-title="" tabIndex={-1}>
          {isToday ? "오늘" : monthDay(date)} <small>{isToday ? monthDay(date) : weekday(date)}</small>
        </h2>
        {rows.length > 0 && <span className="day-sum"><Money value={total(rows)} /></span>}
      </div>
      {rows.length ? (
        <>
          <div className="day-people">
            {groups.map(({ person, name, items }) => (
              <button key={person} type="button" aria-haspopup="dialog" onClick={() => setFilter(person)}>
                <PersonMark owner={person} size={16} />{name} <Money value={total(items)} />
              </button>
            ))}
          </div>
          <div className="rows">
            {rows.slice(0, DAY_ROWS).map((row) => <RecordRow key={row.id} row={row} payer pane />)}
          </div>
          {rows.length > DAY_ROWS && (
            <button type="button" className="day-more" aria-haspopup="dialog" onClick={() => setFilter("all")}>
              {rows.length - DAY_ROWS}건 더 <Icon icon={ChevronRight} size={14} />
            </button>
          )}
        </>
      ) : (
        <p className="home-note day-none">이날은 기록이 없어요</p>
      )}
      <Sheet open={filter !== null} keep={false} onOpenChange={() => setFilter(null)} title={`${isToday ? "오늘" : monthDay(date)} 쓴 돈`}>
        <p className="home-note">{shortDate(date)} · 결제자 기준으로 할부도 원금 전체를 더해요.</p>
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
          </div>
        ))}
      </Sheet>
    </section>
  );
}

export function RecentRecords({ rows, current, above }: { rows: MonthSpending[]; current: boolean; above: boolean }) {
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
        <div className="rows">{rows.map((row) => <RecordRow key={row.id} row={row} recent pane />)}</div>
      ) : (
        <EmptyState title={current ? "이전 기록이 없어요" : above ? `${label}의 다른 기록이 없어요` : `${label} 기록이 없어요`} body="쓴 돈을 적으면 최근 것부터 보여요." action="지출 기록하기" onAction={() => openSpending()} />
      )}
    </section>
  );
}
