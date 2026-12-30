"use client";

import { Label } from "@/components/ds/Label";
import { Input } from "@/components/ds/Input";
import { DateField } from "@/components/ds/DateField";
import { SearchField } from "@/components/ds/SearchField";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { Icon } from "@/components/ds/Icon";
import type { Owner, PayKind } from "@/lib/types";
import { PAY_KIND_LABEL } from "@/lib/types";
import { useData } from "@/lib/store";
import { advancedRows, cardBillRows, cardBills, currentMonth, nameOf, spendingsIn, spendingsToReview, sum } from "@/lib/calc";
import { monthName, num, shortDate } from "@/lib/format";
import { leaveDetail } from "@/lib/navigationMotion";
import { MonthHeader } from "@/components/MonthHeader";
import { Money } from "@/components/ui";
import { EmptyState } from "@/components/ds/EmptyState";
import { SpendingDays } from "@/components/SpendingDays";
import { Morph } from "@/components/Morph";
import { usePrimaryAction, useSheets } from "@/components/Shell";
import { FIRST_SPENDING_DATE, LAST_SPENDING_DATE, samePlace, searchSpendings, type SpendingQuery } from "@/lib/ledger";
import { Button } from "@/components/ds/Button";
import { Badge } from "@/components/ds/Badge";
import { Divider } from "@/components/ds/Divider";
import { Card } from "@/components/ds/Card";

type KindFilter = "all" | PayKind;
type OwnerFilter = "all" | Owner;

// 들어온 화면(?from=)으로 돌아간다. 알림처럼 표시 없이 들어왔거나 주소로 바로 열었으면 그 화면으로 바꿔 놓는다
const ORIGIN = { home: { label: "홈", href: "/" }, ledger: { label: "가계부", href: "/ledger/" }, check: { label: "체크", href: "/check/" }, review: { label: "돌아보기", href: "/ledger/review/" } } as const;

/** 모든 기록 — 가계부 탭의 "모든 기록 보기", 홈의 "전체 보기", 알림의 "확인할 지출"(?review=1)에서 들어온다 */
export default function AllSpendingsPage() {
  const q = useSearchParams();
  const review = q.get("review") === "1";
  const from = (["home", "ledger", "check", "review"] as const).find((x) => x === q.get("from")) ?? null;
  return <SpendingsList key={q.toString()} review={review} globalReview={q.get("scope") === "all"} search={!review && q.get("search") === "1"} from={from} settle={q.get("settle") === "1"} cardId={q.get("card")} like={q.get("like")} />;
}

function SpendingsList({ review: needsReview, globalReview, search, from, settle, cardId, like }: { like: string | null; settle: boolean; cardId: string | null; review: boolean; globalReview: boolean; search: boolean; from: keyof typeof ORIGIN | null }) {
  const { data, month, today } = useData();
  const which = monthName(month, currentMonth(data.settings.cycle_start, today));
  const s = data.settings;
  const router = useRouter();
  const origin = ORIGIN[from ?? "ledger"];
  const { openSpending } = useSheets();
  usePrimaryAction("지출 기록", "spending", () => openSpending());
  const [kind, setKind] = useState<KindFilter>("all");
  const [owner, setOwner] = useState<OwnerFilter>("all");
  const setNeedsReview = (review: boolean) => {
    const q = new URLSearchParams();
    if (from) q.set("from", from);
    if (globalReview) q.set("scope", "all");
    if (review) q.set("review", "1");
    router.replace(`/ledger/all/${q.size ? `?${q}` : ""}`, { scroll: false });
  };

  const allPeriods = needsReview && (from === null || globalReview);
  const monthly = allPeriods || search ? [] : spendingsIn(data, month);
  const reviews = allPeriods ? spendingsToReview(data) : monthly.filter((r) => r.review?.length);
  // 체크의 정산·카드값에서 왔으면 그 금액에 든 기록만. 계산이 쓰는 목록을 그대로 받아 합계가 어긋나지 않는다
  const same = like ? samePlace(monthly, like) : [];
  const bill = cardId ? cardBills(data, month).find((b) => b.card.id === cardId) : undefined;
  const part = bill
    ? { title: `${bill.card.name} 쓴 내역`, rows: cardBillRows(data, month, bill.card), note: bill.usage ? `${shortDate(bill.usage.start)}부터 ${shortDate(bill.usage.last)}까지 쓴 것` : "지난달에 쓴 것" }
    : settle ? { title: "정산에 들어간 기록", rows: advancedRows(data, month), note: "공동 지출을 개인 돈으로 먼저 낸 기록이에요" } : same.length ? { title: `${same[0].memo.trim()} 기록`, rows: same, note: `${which}에 같은 곳에서 쓴 것` } : null;
  const autoPaid = bill && part ? bill.dueAmount - bill.dueWedding - sum(part.rows, (r) => r.amount) : 0;
  const all = part ? part.rows : needsReview ? reviews : monthly;
  const reviewCount = reviews.length;
  const rows = all.filter((r) => (kind === "all" || r.pay_kind === kind) && (owner === "all" || r.owner === owner));
  const count = (k: KindFilter, o: OwnerFilter) => all.filter((r) => (k === "all" || r.pay_kind === k) && (o === "all" || r.owner === o)).length;

  return (
    <>
      <MonthHeader
        name={search ? "전체 기간 검색" : "모든 기록"}
        sub={allPeriods || search ? "" : undefined}
        back={
          <button type="button" className="back-btn" onClick={() => leaveDetail(router, origin.href, from !== null)}>
            <Icon icon={ChevronLeft} />
            {origin.label}
          </button>
        }
      />
      {search ? <SpendingSearch /> : (
      <section className="group" aria-labelledby="list-h">
        <div className="group-head">
          <h2 id="list-h">{part ? part.title : allPeriods ? "전체 기간 · 확인할 지출" : needsReview ? "확인할 지출" : "모든 기록"}</h2>
          <span className="aside">
            {rows.length}건 · <Money value={sum(rows, (r) => r.amount)} />
          </span>
        </div>
        <Card>
          {part ? (
            <p className="lg-sum">{part.note}{autoPaid > 0 && ` · 자동결제 고정비 ${num(autoPaid)}원은 플랜에 있어요`}{bill && bill.dueWedding > 0 && ` · 결혼 준비로 낸 ${num(bill.dueWedding)}원은 생활비가 아니라 여기에 없어요`}</p>
          ) : (
            <Link className="more-row" href={`/ledger/all/?search=1${from ? `&from=${from}` : ""}`} replace>
              전체 기간 검색
            </Link>
          )}
          <div className="chips scroll" role="group" aria-label="필터" style={{ marginBottom: 6 }}>
            {!part && (needsReview || reviewCount > 0) && (
              <>
                <button type="button" className="chip" aria-pressed={needsReview} onClick={() => setNeedsReview(!needsReview)}>
                  확인 필요 <Badge count={reviewCount} />
                </button>
                <Divider vertical />
              </>
            )}
            {(["all", "card", "cash", "transfer"] as KindFilter[]).map((k) => (
              <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>
                {k === "all" ? "전체" : PAY_KIND_LABEL[k]} <Badge count={count(k, owner)} />
              </button>
            ))}
            <Divider vertical />
            {(["all", "joint", "a", "b"] as OwnerFilter[]).map((o) => (
              <button key={o} type="button" className="chip" aria-pressed={owner === o} onClick={() => setOwner(o)}>
                {o === "all" ? "모두" : o === "joint" ? "공동" : nameOf(s, o)}
              </button>
            ))}
          </div>
          {/* 거르기를 바꾸면 빠지는 기록은 흐려지고, 남는 기록은 새 자리로 미끄러지고, 들어오는 기록은 떠오른다 (Morph) */}
          <Morph track=":scope > *, .rows > *">
            {rows.length === 0 ? (
              <div style={{ marginTop: 12 }}>
                {all.length === 0 ? (
                  part ? (
                    <EmptyState title="들어간 기록이 없어요" />
                  ) : needsReview ? (
                    <EmptyState title="확인할 지출이 없어요" action="모든 기록 보기" onAction={() => setNeedsReview(false)} />
                  ) : (
                    <EmptyState title={`${which} 기록이 아직 없어요`} action="지출 기록하기" onAction={() => openSpending()} />
                  )
                ) : (
                  <EmptyState
                    title="이 조건에 맞는 기록이 없어요"
                    body={allPeriods ? `전체 기간 확인할 지출 ${all.length}건 중에는 없어요.` : `${which} 기록 ${all.length}건 중에는 없어요.`}
                    action="거르기 지우기"
                    onAction={() => {
                      setKind("all");
                      setOwner("all");
                    }}
                  />
                )}
              </div>
            ) : (
              <SpendingDays rows={rows} showYear={allPeriods} />
            )}
          </Morph>
        </Card>
      </section>
      )}
    </>
  );
}

const EMPTY_QUERY: SpendingQuery = { text: "", amount: "", from: "", to: "" };

function SpendingSearch() {
  const { data, loadSpendingsFrom, loaded, error } = useData();
  const [query, setQuery] = useState(EMPTY_QUERY);
  const [limit, setLimit] = useState(60);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; ok: boolean } | null>(null);
  const resultReady = loaded === "full" && result?.attempt === attempt;
  const ready = resultReady && result.ok;
  const failed = (resultReady && !result.ok) || (loaded !== "full" && Boolean(error));
  const rows = ready ? searchSpendings(data.spendings, query) : [];
  const setField = (key: keyof SpendingQuery, value: string) => {
    setLimit(60);
    setQuery((old) => ({ ...old, [key]: value }));
  };

  useEffect(() => {
    if (loaded !== "full") return;
    let active = true;
    void loadSpendingsFrom(FIRST_SPENDING_DATE).then((ok) => {
      if (active) setResult({ attempt, ok });
    });
    return () => { active = false; };
  }, [attempt, loaded, loadSpendingsFrom]);

  return (
    <section className="group" aria-labelledby="search-h">
      <div className="group-head">
        <h2 id="search-h">전체 기간 검색</h2>
        {ready && <span className="aside" role="status">{rows.length}건 · <Money value={sum(rows, (r) => r.amount)} /></span>}
      </div>
      <Card aria-busy={!ready && !failed}>
        <div className="field">
          <Label htmlFor="spending-search-text">상호 또는 메모</Label>
          <SearchField id="spending-search-text" value={query.text} onChange={(e) => setField("text", e.target.value)} onClear={() => setField("text", "")} />
        </div>
        <div className="field">
          <Label htmlFor="spending-search-amount">결제 금액 (원, 할부는 전액)</Label>
          <Input id="spending-search-amount" className="input" inputMode="numeric" value={query.amount} onChange={(e) => setField("amount", e.target.value)} />
        </div>
        <div className="inline-fields field">
          <div className="field" style={{ marginTop: 0 }}>
            <Label htmlFor="spending-search-from">구매일 시작</Label>
            <DateField id="spending-search-from" className="input" min={FIRST_SPENDING_DATE} max={query.to || LAST_SPENDING_DATE} value={query.from} onChange={(e) => setField("from", e.target.value)} />
          </div>
          <div className="field" style={{ marginTop: 0 }}>
            <Label htmlFor="spending-search-to">구매일 끝</Label>
            <DateField id="spending-search-to" className="input" min={query.from || FIRST_SPENDING_DATE} max={LAST_SPENDING_DATE} value={query.to} onChange={(e) => setField("to", e.target.value)} />
          </div>
        </div>
        {Object.values(query).some(Boolean) && (
          <Button variant="plain" size="sm" onClick={() => { setQuery(EMPTY_QUERY); setLimit(60); }}>검색 조건 지우기</Button>
        )}
        {failed ? (
          <EmptyState title="전체 기간 기록을 불러오지 못했어요" action={loaded === "full" ? "다시 불러오기" : undefined} onAction={() => setAttempt((n) => n + 1)} />
        ) : !ready ? (
          <p className="s" role="status">전체 기간 기록을 불러오고 있어요.</p>
        ) : rows.length === 0 ? (
          <EmptyState title="검색 조건에 맞는 기록이 없어요" />
        ) : (
          <>
            <SpendingDays rows={rows} showYear limit={limit} />
            {rows.length > limit && (
              <button type="button" className="more-row" onClick={() => setLimit(limit + 60)}>
                다음 {Math.min(60, rows.length - limit)}건 보기
              </button>
            )}
          </>
        )}
      </Card>
    </section>
  );
}
