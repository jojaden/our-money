import { currentMonth, spendingsIn, type LivingStatus } from "./calc";
import { num } from "./format";
import type { Data } from "./types";

export const HOME_CARDS = ["living", "todo", "today", "allowance", "cards", "recent"];

/** 예산을 넘었거나 빨리 쓰고 있을 때의 한 줄 */
export function budgetWarning(s: LivingStatus): string | undefined {
  if (s.left < 0) return "예산 초과";
  if (s.reserved > 0 && s.available <= 0) return "일정에 남겨 둔 돈을 빼면 쓸 수 있는 돈이 없어요";
  if (s.budget && s.pace !== null && s.spent > s.pace) return `예상보다 ${num(s.spent - s.pace)}원 더 썼어요`;
}

/** 홈 생활비 막대 아래 한 줄: "이번 달 돈이 충분한가"에 답한다. amount 는 굵게 쓸 금액 */
export function balanceNote(s: LivingStatus): { warn?: boolean; before: string; amount?: string; after?: string } | null {
  // 초과는 이름표와 막대가 이미 말한다
  if (s.left < 0) return null;
  const warn = budgetWarning(s);
  if (warn) return { warn: true, before: warn };
  if (s.pace === null) return null;
  if (!s.perDay) return { before: `${s.daysLeft}일 남았어요` };
  const amount = `${num(s.perDay)}원`;
  return s.daysLeft === 1
    ? { before: "오늘 ", amount, after: " 쓸 수 있어요" }
    : { before: `오늘부터 ${s.daysLeft}일간 하루 `, amount, after: "씩 쓸 수 있어요" };
}

export function homeRecords(data: Data, month: string, today: string) {
  const current = month === currentMonth(data.settings.cycle_start, today);
  const daily = current ? data.spendings.filter((x) => x.date === today).sort((a, b) => b.created_at.localeCompare(a.created_at)) : [];
  // 오늘과 같은 날짜에 배분된 이전 구매의 할부 회차는 월 기록에 남긴다.
  const recent = spendingsIn(data, month).filter((x) => !current || (x.inst?.orig ?? x).date !== today).slice(0, 4);
  return { daily, recent, current };
}
