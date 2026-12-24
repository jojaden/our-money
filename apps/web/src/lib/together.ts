import { goalProgress, monthRow, periodOf } from "./calc";
import type { Data } from "./types";

export function sharedSavingGoals(data: Data, month: string) {
  const recorded = new Set(data.month_items.filter((item) => item.month === month && !item.skipped).map((item) => item.plan_item_id));
  const goals = [];
  const seen = new Set<string>();
  for (const item of data.plan_items) {
    if (item.group !== "saving" || (item.payer !== "joint" && !item.pair_id)) continue;
    if (!recorded.has(item.id) && (!item.active || (item.start_month && month < item.start_month) || (item.end_month && month > item.end_month))) continue;
    const id = item.pair_id ?? item.id;
    if (seen.has(id)) continue;
    const progress = goalProgress(data, item, month);
    if (!progress) continue;
    seen.add(id);
    goals.push({ id, name: item.name, ...progress });
  }
  return goals;
}

/** 구입한 달에 원거래를 한 번만 고른다. 지난 할부 회차와 삭제된 거래는 선택 목록에 없다. */
export function jointSpendingChoices(data: Data, month: string) {
  const period = periodOf(month, data.settings.cycle_start);
  const options = data.spendings.filter((row) => row.owner === "joint" && row.amount > 0 && row.date >= period.start && row.date <= period.last)
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
  const row = monthRow(data, month);
  const a = options.find((option) => option.id === row?.favorite_a) ?? null;
  const b = options.find((option) => option.id === row?.favorite_b) ?? null;
  return { options, a, b, match: a && a.id === b?.id ? a : null };
}
