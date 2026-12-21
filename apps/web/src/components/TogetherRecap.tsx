import { useEffect, useState } from "react";
import { currentMonth, nameOf, periodOf } from "@/lib/calc";
import { categoryName } from "@/lib/categories";
import { monthLabel, shortDate } from "@/lib/format";
import { FIRST_SPENDING_DATE } from "@/lib/ledger";
import { useData } from "@/lib/store";
import { recapMonths, togetherMonthRecap, togetherYearRecap } from "@/lib/together-recap";
import type { Data, Spending } from "@/lib/types";
import { Money } from "./ui";
import { Sheet } from "./ds/Sheet";
import { EmptyState } from "./ds/EmptyState";
import { Segmented } from "./ds/Segmented";
import { ChevronRight, History } from "lucide-react";
import { Icon } from "./ds/Icon";
import { Card, CardHeader } from "./ds/Card";
import { ListRow } from "./ds/ListRow";

type View = "month" | "year";
type MonthRecap = ReturnType<typeof togetherMonthRecap>;

export function TogetherRecapButton({ month }: { month: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rows">
      <ListRow onClick={() => setOpen(true)} lead={<span className="home-icon"><Icon icon={History} /></span>} trail={<Icon icon={ChevronRight} size={16} />}>
        <div className="t">월간·연간 돌아보기</div>
      </ListRow>
      <Sheet open={open} onOpenChange={setOpen} title="함께 돌아보기" keep={false}>
        {open && <RecapPicker month={month} />}
      </Sheet>
    </div>
  );
}

function RecapPicker({ month }: { month: string }) {
  const { data, today } = useData();
  const [view, setView] = useState<View>("month");
  const [year, setYear] = useState(month.slice(0, 4));
  const [monthNumber, setMonthNumber] = useState(month.slice(5));
  const initialYear = Number(month.slice(0, 4));
  const latestYear = Math.max(Number(currentMonth(data.settings.cycle_start, today).slice(0, 4)), initialYear);
  const earliestYear = Math.min(Number(FIRST_SPENDING_DATE.slice(0, 4)), initialYear);
  const selectedMonth = `${year}-${monthNumber}`;
  const start = periodOf(view === "year" ? `${year}-01` : selectedMonth, data.settings.cycle_start).start;
  const id = view === "year" ? year : selectedMonth;

  return (
    <>
      <Segmented label="돌아보기 단위" value={view} onChange={setView} options={[
        { value: "month", label: "월간" },
        { value: "year", label: "연간" },
      ]} />
      <div className="field" style={{ marginTop: "var(--layout-section-gap)" }}>
        <label htmlFor="together-recap-year">가계부 연도</label>
        <select id="together-recap-year" className="select" value={year} onChange={(event) => setYear(event.target.value)}>
          {Array.from({ length: latestYear - earliestYear + 1 }, (_, index) => latestYear - index).map((value) => (
            <option key={value} value={value}>{value}년</option>
          ))}
        </select>
      </div>
      {view === "month" && (
        <div className="field">
          <label htmlFor="together-recap-month">가계부 월</label>
          <select id="together-recap-month" className="select" value={monthNumber} onChange={(event) => setMonthNumber(event.target.value)}>
            {recapMonths(year).map((value) => (
              <option key={value} value={value.slice(5)}>{monthLabel(value)}</option>
            ))}
          </select>
        </div>
      )}
      <RecapRecords key={start} start={start} view={view} id={id} onMonth={(value) => {
        setMonthNumber(value.slice(5));
        setView("month");
      }} />
    </>
  );
}

function RecapRecords({ start, view, id, onMonth }: { start: string; view: View; id: string; onMonth: (month: string) => void }) {
  const { data, loaded, error, loadSpendingsFrom, reload } = useData();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; ok: boolean } | null>(null);

  useEffect(() => {
    if (loaded !== "full") return;
    let active = true;
    void loadSpendingsFrom(start).then((ok) => {
      if (active) setResult({ attempt, ok });
    });
    return () => { active = false; };
  }, [attempt, loaded, loadSpendingsFrom, start]);

  if (loaded !== "full" && error) {
    return <EmptyState title="돌아보기 기록을 불러오지 못했어요" error action="다시 시도" onAction={() => void reload()} />;
  }
  if (loaded !== "full" || result?.attempt !== attempt) return <p className="help" role="status">돌아보기 기록을 불러오고 있어요.</p>;
  if (!result.ok) {
    return <EmptyState title="돌아보기 기록을 불러오지 못했어요" error action="다시 시도" onAction={() => setAttempt(attempt + 1)} />;
  }

  if (view === "month") {
    const recap = togetherMonthRecap(data, id);
    return (
      <section className="group" aria-label={`${monthLabel(id)} 돌아보기`}>
        <p className="help">{recap.period.start} ~ {recap.period.last}</p>
        {recap.saved === null ? <EmptyState title="이 달에는 남긴 기록이 없어요" /> : (
          <>
            <Card>
              <CardHeader title="함께 모은 돈" aside={<Money value={recap.saved} />} />
              <p className="help">완료한 공동 저축만 더했어요.</p>
            </Card>
            {recap.goals.length > 0 && (
              <Card style={{ marginTop: "var(--layout-section-gap)" }}>
                <CardHeader title="함께 이룬 목표" />
                {recap.goals.map((goal) => <ListRow key={goal.id} trail={<Money value={goal.target} />}>
                  <span className="t">{goal.name}</span>
                </ListRow>)}
              </Card>
            )}
            <Card style={{ marginTop: "var(--layout-section-gap)" }}>
              <CardHeader title="각자 고른 공동 지출" />
              <RecapChoices data={data} recap={recap} />
            </Card>
          </>
        )}
      </section>
    );
  }

  const year = togetherYearRecap(data, id);
  return (
    <section className="group" aria-label={`${id}년 돌아보기`}>
      {year.saved === null ? <EmptyState title="이 해에는 남긴 기록이 없어요" /> : (
        <Card>
          <CardHeader title="함께 모은 돈" aside={<Money value={year.saved} />} />
          <p className="help">기록이 있는 {year.recorded}개월의 완료한 공동 저축</p>
          <p className="help">고른 공동 지출 {year.selections}건 · 둘이 같은 지출을 고른 달 {year.matches}개월</p>
          {year.goals.length > 0 && (
            <>
              <div className="card-head" style={{ marginTop: "var(--layout-section-gap)" }}><h3>함께 이룬 목표</h3></div>
              {year.goals.map((goal) => (
                <ListRow key={goal.id} trail={<Money value={goal.target} />}>
                  <div><div className="t">{goal.name}</div><div className="s">{monthLabel(goal.month)} 달성</div></div>
                </ListRow>
              ))}
            </>
          )}
        </Card>
      )}
      <Card style={{ marginTop: "var(--layout-section-gap)" }}>
        <CardHeader title="월별 기록" />
        <div className="rows">
          {year.months.map((recap) => (
            <ListRow key={recap.month} onClick={() => onMonth(recap.month)}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="t">{monthLabel(recap.month)} 돌아보기</div>
                <div className="s">{recap.saved === null ? "기록 없음" : <>공동 저축 <Money value={recap.saved} /></>}</div>
                {Boolean(recap.a || recap.b) && <RecapChoices data={data} recap={recap} />}
              </div>
            </ListRow>
          ))}
        </div>
      </Card>
    </section>
  );
}

function RecapChoices({ data, recap }: { data: Data; recap: MonthRecap }) {
  const a = nameOf(data.settings, "a");
  const b = nameOf(data.settings, "b");
  const describe = (spending: Spending) => (
    <>{spending.memo || categoryName(data.categories, spending.category_id) || "공동 지출"} · {shortDate(spending.date)} · <Money value={spending.amount} /></>
  );
  if (recap.match) {
    return <div className="s wrap">{a}·{b} 같은 지출 선택 · {describe(recap.match)}</div>;
  }
  return (
    <>
      <div className="s wrap">{a} · {recap.a ? describe(recap.a) : "선택 없음"}</div>
      <div className="s wrap">{b} · {recap.b ? describe(recap.b) : "선택 없음"}</div>
    </>
  );
}
