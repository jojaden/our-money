import { useEffect, useState } from "react";
import { currentMonth, periodOf } from "@/lib/calc";
import { monthLabel } from "@/lib/format";
import { FIRST_SPENDING_DATE } from "@/lib/ledger";
import { useData } from "@/lib/store";
import { recapMonths, togetherMonthRecap, togetherYearRecap } from "@/lib/together-recap";
import { Money } from "./ui";
import { Sheet } from "./ds/Sheet";
import { EmptyState } from "./ds/EmptyState";
import { Segmented } from "./ds/Segmented";
import { Card, CardHeader } from "./ds/Card";
import { ListRow } from "./ds/ListRow";

type View = "month" | "year";

/**
 * 함께 돌아보기 — 달력 말일의 홈 알림·알림함에서 연다(month: 그 달력 달). 월간·연간을 고른다.
 * 둘이 고르던 '잘 쓴 공동 지출'은 더 보이지 않는다(지난 기록은 DB 에 그대로 둔다).
 */
export function TogetherRecapSheet({ month, open, onOpenChange }: { month: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="함께 돌아보기">
      {open && <RecapPicker month={month} />}
    </Sheet>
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
              </div>
            </ListRow>
          ))}
        </div>
      </Card>
    </section>
  );
}
