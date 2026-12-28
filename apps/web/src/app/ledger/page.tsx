"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarDays, ChevronRight, Search } from "lucide-react";
import { DailyBars } from "@/components/DailyBars";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { Icon } from "@/components/ds/Icon";
import { PersonMark } from "@/components/ds/PersonMark";
import { MonthHeader } from "@/components/MonthHeader";
import { Morph, still } from "@/components/Morph";
import { ReviewCard } from "@/components/Review";
import { usePrimaryAction, useSheets } from "@/components/Shell";
import { SpendCurve } from "@/components/SpendCurve";
import { SpendingDays } from "@/components/SpendingDays";
import { StatTiles } from "@/components/StatTiles";
import { UseList } from "@/components/UseList";
import { addMonths, allowanceStatus, currentMonth, groupTotals, itemsOf, livingStatus, nameOf, periodOf, spendingsIn, sum } from "@/lib/calc";
import { monthDay, monthLabel, monthName, num } from "@/lib/format";
import { ledgerUse, lineOf } from "@/lib/ledger";
import { useMatch } from "@/lib/media";
import { useData } from "@/lib/store";
import type { Owner } from "@/lib/types";

const OWNERS: Owner[] = ["joint", "a", "b"];
/** 고르기로 쌓은 기록인지 — `모두 보기`가 뒤로 가기를 써서 기록이 남지 않게 한다 */
const PICKED = "ledgerPicked";

/** 고른 사람·분류·날짜는 주소에 있다. 처음 고를 때만 기록을 쌓아, 뒤로 가면 화면을 떠나지 않고 고른 것이 풀린다 */
function usePick() {
  const q = useSearchParams();
  const who = OWNERS.find((o) => o === q.get("who")) ?? null;
  const go = (next: { who?: Owner | null; cat?: string | null; day?: string | null }) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ who, ...next })) if (v) p.set(k, v);
    const url = `/ledger/${p.size ? `?${p}` : ""}`;
    const on = Boolean(next.cat || next.day);
    if (!on && window.history.state?.[PICKED]) {
      // 고르며 쌓은 기록을 물린 뒤, 돌아간 자리에 지금 보는 사람을 남긴다
      window.addEventListener("popstate", () => setTimeout(() => window.history.replaceState({}, "", url)), { once: true });
      window.history.back();
    }
    else if (on && !window.history.state?.[PICKED]) window.history.pushState({ [PICKED]: true }, "", url);
    // 지금 상태를 통째로 넘기면 Next 가 자기 이동으로 보고 주소 바뀜을 화면에 알리지 않는다
    else window.history.replaceState({ [PICKED]: window.history.state?.[PICKED] }, "", url);
  };
  return { who, cat: q.get("cat"), day: q.get("day"), go };
}

/** 지난달과 견주려면 그 기록이 다 와 있어야 한다 */
function usePreviousReady(start: string): "ready" | "loading" | "failed" {
  const { loaded, error, loadSpendingsFrom } = useData();
  const [load, setLoad] = useState<{ start: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (loaded !== "full") return;
    let active = true;
    void loadSpendingsFrom(start).then((ok) => {
      if (active) setLoad({ start, ok });
    });
    return () => { active = false; };
  }, [loaded, start, loadSpendingsFrom]);
  if (loaded === "full" && load?.start === start) return load.ok ? "ready" : "failed";
  return loaded !== "full" && error ? "failed" : "loading";
}

/** 가계부 — 얼마 썼는지, 어디에 썼는지, 그 기록. 분류나 날짜를 누르면 아래 기록이 그것만 남는다 */
export default function LedgerPage() {
  const { data, month, today } = useData();
  const s = data.settings;
  const { openSpending } = useSheets();
  usePrimaryAction("지출 기록", "spending", () => openSpending());
  const pick = usePick();
  const { who } = pick;

  const previousMonth = addMonths(month, -1);
  const period = periodOf(month, s.cycle_start);
  const all = spendingsIn(data, month);
  const previous = spendingsIn(data, previousMonth);
  const compare = usePreviousReady(periodOf(previousMonth, s.cycle_start).start);
  const which = monthName(month, currentMonth(s.cycle_start, today));
  // 할부 몫이 아니라 원래 기록을 확인한다
  const reviews = all.filter((r) => r.review?.length).map((r) => r.inst?.orig ?? r);

  const use = ledgerUse(data, month, today, all, previous).filter((r) => !who || r.owner === who);
  // 없는 분류나 이 달에 없는 날이면 조용히 고르지 않은 것으로 본다
  const line = use.find((r) => r.key === pick.cat) ?? null;
  const day = !line && pick.day && pick.day >= period.start && pick.day <= period.last && pick.day <= today ? pick.day : null;
  const picked = Boolean(line || day);
  const rows = all.filter((r) => (!who || r.owner === who) && (!line || lineOf(data, r) === line.key) && (!day || r.date === day));
  const budget = who === "joint" ? livingStatus(data, month, today) : who ? allowanceStatus(data, month, who, today) : null;
  const whoName = (o: Owner) => (o === "joint" ? "공동" : nameOf(s, o));
  const title = line ? `${line.name} 기록` : day ? `${monthDay(day)} 기록` : who ? `${whoName(who)} 기록` : `${monthLabel(month)} 기록`;

  // 고른 결과가 화면 아래에 있으면 제목과 몇 줄이 보일 만큼만 올린다
  const list = useRef<HTMLHeadingElement>(null);
  const pickKey = line?.key ?? day;
  const shownKey = useRef(pickKey);
  useEffect(() => {
    if (shownKey.current === pickKey) return;
    shownKey.current = pickKey;
    const el = list.current;
    if (pickKey && el && el.getBoundingClientRect().top > window.innerHeight * 0.6) el.scrollIntoView({ block: "center", behavior: still() ? "auto" : "smooth" });
  }, [pickKey]);

  // 폰에서 날짜를 고르면 그날 기록이 그래프 바로 아래로 온다
  const wide = useMatch("(min-width: 1024px)");
  const dayFirst = Boolean(day) && !wide;
  const records = (
    <section className="lg-group" aria-labelledby="list-h">
      <div className="group-head">
        <h2 id="list-h" ref={list} aria-live="polite">{title} <span className="count">{rows.length}<span className="sr-only">건</span></span></h2>
        {picked ? (
          <Button variant="gray" size="sm" onClick={() => pick.go({})}>모두 보기</Button>
        ) : (
          <Link href="/ledger/all/?from=ledger&search=1" className="iconbtn" aria-label="전체 기간 검색"><Icon icon={Search} /></Link>
        )}
      </div>
      {picked && rows.length > 1 && <p className="lg-sum">하나씩 더하면 {num(sum(rows, (r) => r.amount))}원이에요</p>}
      <Morph track=":scope > *, .rows > *" follow quick>
        {rows.length > 0 ? (
          <SpendingDays rows={rows} limit={picked || who ? undefined : 5} by={line ? "line" : day ? "day" : undefined} />
        ) : picked || who ? (
          <p className="empty">{day ? "이날은 기록이 없어요." : "아직 기록이 없어요."}</p>
        ) : (
          <EmptyState title={`${which} 기록이 아직 없어요`} body="쓴 돈을 적으면 그래프와 분류가 함께 채워져요. 자주 쓰는 지출은 금액 바로 아래에 있어요." action="지출 기록하기" onAction={() => openSpending()} />
        )}
      </Morph>
      {!picked && !who && all.length > 5 && (
        <Link className="more-row" href="/ledger/all/?from=ledger">모든 기록 <b>{all.length}건</b> 보기</Link>
      )}
      {day && (
        <Link className="ck-plan" href={`/calendar/?day=${day}`}>
          <Icon icon={CalendarDays} />
          <span>이날 일정도 보기</span>
          <Icon icon={ChevronRight} />
        </Link>
      )}
    </section>
  );

  return (
    <div className="lg">
      <MonthHeader name="가계부" />
      <div className="grid">
        <div className="col span-7">
          <SpendCurve month={month} prevMonth={previousMonth} cycleStart={s.cycle_start} today={today} rows={all} prevRows={previous} compare={compare}
            picked={day} onPick={(d) => pick.go({ day: d })}
            daily={<DailyBars rows={all} month={month} cycleStart={s.cycle_start} today={today} picked={day} onPick={(d) => pick.go({ day: d })} />} />

          {dayFirst ? records : <ReviewCard rows={reviews} />}

          <section className="lg-group" aria-labelledby="cat-h">
            <div className="group-head"><h2 id="cat-h">어디에 썼나요</h2></div>
            <div className="lg-who" role="group" aria-label="누구 돈">
              {([null, ...OWNERS] as (Owner | null)[]).map((o) => (
                <button key={o ?? "all"} type="button" className="chip" aria-pressed={who === o} onClick={() => pick.go({ who: o })}>
                  {o && <PersonMark owner={o} size={16} />}{o ? whoName(o) : "전체"}
                </button>
              ))}
            </div>
            {who && budget && (
              <p className="lg-budget">
                {who === "joint" ? "공동 생활비" : `${whoName(who)} 용돈`} <b>{num(budget.spent)}원</b>{budget.budget > 0 ? ` · 예산 ${num(budget.budget)}원의 ${Math.round((budget.spent / budget.budget) * 100)}%` : " · 예산 없음"}
                {budget.own && ` · ${monthDay(budget.period.start)}부터 ${monthDay(budget.period.last)}까지`}
              </p>
            )}
            <Morph track=":scope > *, .lg-use > *" follow quick>
              {use.some((r) => r.spent > 0 || r.budget > 0 || r.key === pick.cat) ? (
                <UseList rows={use} compared={compare === "ready"} picked={line?.key ?? null} onPick={(key) => pick.go({ cat: key })} />
              ) : <p className="empty">아직 쓴 돈이 없어요.</p>}
            </Morph>
          </section>
        </div>

        <div className="col span-5">
          {!dayFirst && records}

          <section className="lg-group" aria-labelledby="stat-h">
            <div className="group-head"><h2 id="stat-h">{which} 돌아보기</h2></div>
            <StatTiles rows={all} period={period} today={today} saving={groupTotals(itemsOf(data, month)).saving} />
          </section>
        </div>
      </div>
    </div>
  );
}
