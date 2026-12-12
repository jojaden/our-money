import { addMonths, periodOf, sum, type MonthSpending } from "./calc";
import type { Spending } from "./types";

// 지출 날짜의 DB 허용 범위 (supabase/schema.sql).
export const FIRST_SPENDING_DATE = "2000-01-01";
export const LAST_SPENDING_DATE = "2100-12-31";

export interface SpendingQuery {
  text: string;
  amount: string;
  from: string;
  to: string;
}

export function searchSpendings(rows: Spending[], query: SpendingQuery): Spending[] {
  const term = query.text.trim().normalize("NFC").toLowerCase();
  const amount = query.amount.trim().replace(/,/g, "");
  if (amount && !/^\d+$/.test(amount)) return [];
  return rows.filter((row) =>
    (!term || row.memo.normalize("NFC").toLowerCase().includes(term)) &&
    (!amount || row.amount === Number(amount)) &&
    (!query.from || row.date >= query.from) &&
    (!query.to || row.date <= query.to)
  ).sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
}

const DAY = 86_400_000;

/** 가계부 시작일 기준으로 두 기간에 모두 있는 날짜 수만큼 비교한다. */
export function spendingChanges(
  month: string,
  cycleStart: number,
  today: string,
  currentRows: MonthSpending[],
  previousRows: MonthSpending[],
) {
  const current = periodOf(month, cycleStart);
  const previous = periodOf(addMonths(month, -1), cycleStart);
  const dayCount = Math.min(
    1 + (Date.parse(today) - Date.parse(current.start)) / DAY,
    (Date.parse(current.end) - Date.parse(current.start)) / DAY,
    (Date.parse(previous.end) - Date.parse(previous.start)) / DAY,
  );
  if (dayCount <= 0) return null;

  const comparable = (start: string) => ({
    start,
    last: new Date(Date.parse(start) + (dayCount - 1) * DAY).toISOString().slice(0, 10),
  });
  const currentRange = comparable(current.start);
  const previousRange = comparable(previous.start);
  const now = currentRows.filter((row) => row.date >= currentRange.start && row.date <= currentRange.last);
  const before = previousRows.filter((row) => row.date >= previousRange.start && row.date <= previousRange.last);
  const byCategory = new Map<string | null, { current: MonthSpending[]; previous: MonthSpending[] }>();
  for (const [key, rows] of [["current", now], ["previous", before]] as const) {
    for (const row of rows) {
      const category = byCategory.get(row.category_id) ?? { current: [], previous: [] };
      category[key].push(row);
      byCategory.set(row.category_id, category);
    }
  }
  const categories = [...byCategory.entries()].map(([id, rows]) => {
    const currentAmount = sum(rows.current, (r) => r.amount);
    const previousAmount = sum(rows.previous, (r) => r.amount);
    return { id, ...rows, currentAmount, previousAmount, change: currentAmount - previousAmount };
  }).filter((category) => category.change !== 0)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  return { currentRange, previousRange, hasPrevious: before.length > 0, categories };
}
