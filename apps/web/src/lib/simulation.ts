import { flowsOf, itemsOf, lanes, livingStatus, periodOf, transfersOf, type Transfer } from "./calc";
import type { Data, Month, Spending } from "./types";

/** 선택한 플랜 기간의 공동 생활비 구매와 분담률 변경을 메모리에서만 비교한다. */
export function simulatePlan(data: Data, month: Month, today: string, purchase: number, fixedRatioA: number | null) {
  const period = periodOf(month.id, data.settings.cycle_start);
  const date = today < period.start ? period.start : today > period.last ? period.last : today;
  const spending: Spending = {
    id: "simulation:purchase",
    date,
    amount: purchase,
    category_id: null,
    pay_kind: "cash",
    account_id: null,
    owner: "joint",
    paid_by: "a",
    memo: "",
    created_at: date,
  };
  const settings = fixedRatioA === null
    ? data.settings
    : { ...data.settings, split_mode: "fixed" as const, ratio_a: fixedRatioA };
  const items = itemsOf(data, month.id);
  const beforeTransfers = transfersOf(data.settings, month, items, data.accounts).transfers;
  const afterTransfers = transfersOf(settings, month, items, data.accounts).transfers;
  const routes = new Map<string, { route: Transfer; before: number; after: number }>();
  for (const route of beforeTransfers) routes.set(route.id, { route, before: route.amount, after: 0 });
  for (const route of afterTransfers) {
    const before = routes.get(route.id)?.before ?? 0;
    routes.set(route.id, { route, before, after: route.amount });
  }

  return {
    date,
    before: {
      living: livingStatus(data, month.id, date),
      lanes: lanes(data.settings, month, items, flowsOf(data, month.id)),
    },
    after: {
      living: livingStatus(purchase > 0 ? { ...data, spendings: [...data.spendings, spending] } : data, month.id, date),
      lanes: lanes(settings, month, items, flowsOf(data, month.id)),
    },
    routes: [...routes.values()].filter(({ before, after }) => before !== after),
  };
}
