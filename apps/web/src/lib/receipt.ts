// 지출을 저장한 직후 "어디에 얼마가 반영됐나"를 보여 주는 값 — 화면(Receipt)이 쓴다. 계산 규칙은 calc.ts 의 것을 그대로 부른다.

import type { Data, Spending } from "./types";
import { addMonths, allowanceStatus, cardBills, livingStatus, monthOf, nameOf, sharedMonthOf } from "./calc";

/** 그 지출이 빠진 예산 한 칸 — 저장 전후의 남은 금액 */
export interface Remain {
  /** "공동 생활비" · "현빈 용돈" */
  who: string;
  /** 예산을 안 정했으면(0) 숫자 없이 "들어가요"만 */
  budget: number;
  before: number;
  after: number;
}

function statusOf(data: Data, row: Spending) {
  if (row.owner === "joint") return livingStatus(data, monthOf(row.date, data.settings.cycle_start));
  return allowanceStatus(data, sharedMonthOf(data.settings, row.date, row.owner), row.owner);
}

/** [data]: 저장하기 전 모습. row 는 새 기록이거나 고친 기록 (같은 id 의 옛 줄은 바뀐다) */
export function remainOf(data: Data, row: Spending): Remain {
  const next: Data = { ...data, spendings: [...data.spendings.filter((x) => x.id !== row.id), row] };
  const st = statusOf(next, row);
  return {
    who: row.owner === "joint" ? "공동 생활비" : `${nameOf(data.settings, row.owner)} 용돈`,
    budget: st.budget,
    before: statusOf(data, row).left,
    after: st.left,
  };
}

/** 카드 결제분에 쌓인 것 */
export interface CardHit {
  name: string;
  /** 그 결제분의 결제일 (정하지 않은 카드는 null) */
  due: string | null;
  amount: number;
  delta: number;
}

/**
 * 이 지출이 어느 카드의 어느 결제분에 얼마나 더해졌나. 카드로 낸 기록이 아니면 null.
 * 날짜가 든 달부터 두 달 뒤까지의 결제분을 저장 전후로 견줘 달라진 첫 결제분을 찾는다(할부는 첫 달).
 */
export function cardHitOf(data: Data, row: Spending): CardHit | null {
  if (row.pay_kind !== "card" || !row.account_id) return null;
  const next: Data = { ...data, spendings: [...data.spendings.filter((x) => x.id !== row.id), row] };
  const start = monthOf(row.date, data.settings.cycle_start);
  for (let i = 0; i < 3; i++) {
    const month = addMonths(start, i);
    const was = cardBills(data, month).find((b) => b.card.id === row.account_id);
    const now = cardBills(next, month).find((b) => b.card.id === row.account_id);
    if (was && now && was.dueAmount !== now.dueAmount) return { name: now.card.name, due: now.dueDate, amount: now.dueAmount, delta: now.dueAmount - was.dueAmount };
  }
  return null;
}

/** 그날 쓴 돈 — 그 지출을 낸 사람이 적은 것만 (상대 기록은 세지 않는다) */
export function dayOf(data: Data, row: Spending): { count: number; total: number } {
  const rows = [...data.spendings.filter((x) => x.id !== row.id), row].filter((x) => x.date === row.date && x.paid_by === row.paid_by);
  return { count: rows.length, total: rows.reduce((a, x) => a + x.amount, 0) };
}
