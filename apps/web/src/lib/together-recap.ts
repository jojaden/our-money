import { actualAmount, addMonths, itemDone, monthRow, periodOf, sum } from "./calc";
import { houseGoalAchievements } from "./house";
import { jointSpendingChoices } from "./together";
import type { Data } from "./types";

export function recapMonths(year: string) {
  return Array.from({ length: 12 }, (_, index) => addMonths(`${year}-01`, index));
}

export function togetherMonthRecap(data: Data, month: string) {
  const row = monthRow(data, month);
  const period = periodOf(month, data.settings.cycle_start);
  const items = data.month_items.filter((item) => item.month === month);
  const confirmedSavings = items.filter((item) =>
    item.group === "saving" && (item.payer === "joint" || item.pair_id) && itemDone(data, item),
  );
  const recorded = Boolean(
    row?.closed_at || row?.note || confirmedSavings.length || items.some((item) => item.paid)
    || data.checks.some((check) => check.month === month)
    || data.spendings.some((spending) => spending.date >= period.start && spending.date < period.end),
  );
  const { a, b, match } = jointSpendingChoices(data, month);

  return {
    month,
    period,
    saved: recorded ? sum(confirmedSavings, actualAmount) : null,
    goals: houseGoalAchievements(data, month),
    a,
    b,
    match,
  };
}

export function togetherYearRecap(data: Data, year: string) {
  const months = recapMonths(year).map((month) => togetherMonthRecap(data, month));
  const recorded = months.filter((month) => month.saved !== null);
  const selected = new Set<string>();
  const goals = new Map<string, ReturnType<typeof togetherMonthRecap>["goals"][number] & { month: string }>();
  for (const { month, a, b, goals: monthlyGoals } of months) {
    if (a) selected.add(a.id);
    if (b) selected.add(b.id);
    for (const goal of monthlyGoals) {
      if (!goals.has(goal.id)) goals.set(goal.id, { ...goal, month });
    }
  }

  return {
    months,
    recorded: recorded.length,
    saved: recorded.length ? sum(recorded, (month) => month.saved ?? 0) : null,
    selections: selected.size,
    matches: months.filter((month) => month.match).length,
    goals: [...goals.values()],
  };
}
