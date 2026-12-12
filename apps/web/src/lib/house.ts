import { addMonths, goalProgress, monthRow } from "./calc";
import { jointSpendingChoices, sharedSavingGoals } from "./together";
import type { Data } from "./types";

export function houseGoalAchievements(data: Data, month: string) {
  if (!monthRow(data, month)) return [];
  const previousMonth = addMonths(month, -1);
  return sharedSavingGoals(data, month).filter((goal) => {
    if (goal.saved < goal.target) return false;
    const plan = data.plan_items.find((item) => (item.pair_id ?? item.id) === goal.id && item.goal_amount === goal.target);
    const before = plan && goalProgress(data, plan, previousMonth);
    return Boolean(before && before.saved < goal.target);
  });
}

export function houseAchievements(data: Data, month: string) {
  const row = monthRow(data, month);
  if (!row) return { goals: [], spending: null, closedAt: null };
  return { goals: houseGoalAchievements(data, month), spending: jointSpendingChoices(data, month).match, closedAt: row.closed_at ?? null };
}
