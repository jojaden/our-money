import { currentMonth, spendingsIn } from "./calc";
import type { Data } from "./types";

export const HOME_CARDS = ["living", "todo", "today", "allowance", "cards", "recent"];

export function homeRecords(data: Data, month: string, today: string) {
  const current = month === currentMonth(data.settings.cycle_start, today);
  const daily = current ? data.spendings.filter((x) => x.date === today).sort((a, b) => b.created_at.localeCompare(a.created_at)) : [];
  // 오늘과 같은 날짜에 배분된 이전 구매의 할부 회차는 월 기록에 남긴다.
  const recent = spendingsIn(data, month).filter((x) => !current || (x.inst?.orig ?? x).date !== today).slice(0, 4);
  return { daily, recent, current };
}
