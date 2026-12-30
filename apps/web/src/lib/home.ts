import { currentMonth, installmentsOf, nameOf, spendingsIn, sum, type CardBill, type LivingStatus } from "./calc";
import { eul, monthDay, num, parseYmd } from "./format";
import { REVIEW_LABEL, type Data, type ReviewField, type Spending } from "./types";

export const HOME_CARDS = ["living", "allowance", "todo", "today", "recent"];

/** 예산을 넘었거나 빨리 쓰고 있을 때의 한 줄 */
function budgetWarning(s: LivingStatus): string | undefined {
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

/** 그날 결제한 것(할부는 산 날 전액) — 합이 달력 칸의 spentByDay 와 같다 */
export function dayRecords(data: Data, date: string): Spending[] {
  return data.spendings.filter((x) => x.date === date).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** day: 위에 내역이 펼쳐진 날. above 는 그 날로 올라가 여기서 빠진 거래가 있다는 뜻 */
export function homeRecords(data: Data, month: string, today: string, day: string) {
  const current = month === currentMonth(data.settings.cycle_start, today);
  const all = spendingsIn(data, month);
  // 산 날로 거른다 — 그 날짜에 배분된 이전 구매의 할부 회차는 위에 없으므로 남긴다.
  const rest = all.filter((x) => (x.inst?.orig ?? x).date !== day);
  return { recent: rest.slice(0, 4), current, above: rest.length < all.length };
}

export type DueRow<T> = { kind: "task"; task: T } | { kind: "early" } | { kind: "review" };
const DUE_ROWS = 3;

/**
 * '챙길 것'에 올릴 줄과 건수. ready 는 지금 할 수 있는 일을 급한 순서로 — 자동으로 나가는 카드값은 넣지 않는다.
 * 줄은 셋까지: 기한 지남 → 오늘 할 일·월급날 이체 → 확인할 지출 → 그 밖의 다음 일 하나. 건수는 보이지 않는 것까지 센다.
 */
export function dueRows<T>({ ready, overdue, today, early, reviews }: { ready: T[]; overdue: (t: T) => boolean; today: (t: T) => boolean; early: number; reviews: number }): { count: number; rows: DueRow<T>[] } {
  const late = ready.filter(overdue);
  const now = ready.filter((t) => !overdue(t) && today(t));
  const next = ready.find((t) => !overdue(t) && !today(t));
  const task = (t: T) => ({ kind: "task", task: t }) as const;
  const rows: DueRow<T>[] = [...late.map(task), ...now.map(task)];
  if (early) rows.push({ kind: "early" });
  if (reviews) rows.push({ kind: "review" });
  if (next) rows.push(task(next));
  return { count: ready.length + early + reviews, rows: rows.slice(0, DUE_ROWS) };
}

/** 확인할 지출의 사유를 할 일로: "분류를 확인해 주세요" */
export function reviewAsk(review: NonNullable<Spending["review"]>): string {
  if (review.includes("canceled")) return "승인이 취소됐는지 확인해 주세요";
  if (review.includes("duplicate")) return "두 번 기록됐는지 확인해 주세요";
  return `${eul(review.map((f) => REVIEW_LABEL[f]).join("·"))} 확인해 주세요`;
}

/**
 * 홈에서 '확인' 한 번으로 끝낼 수 있으면 지금 값들("분류 식비"), 아니면 null — 값이 비었거나(모르는 칸),
 * 고치거나 지워야 하는 취소·중복이 섞인 것은 지출을 열어야 한다.
 */
export function reviewValues(data: Data, x: Spending): string[] | null {
  const value: Partial<Record<ReviewField, () => string | undefined>> = {
    card: () => (x.pay_kind === "card" ? data.accounts.find((a) => a.id === x.account_id)?.name : undefined),
    category: () => data.categories.find((c) => c.id === x.category_id)?.name,
    owner: () => (x.owner === "joint" ? "공동 생활비" : `${nameOf(data.settings, x.owner)} 용돈`),
    installment: () => (x.pay_kind !== "card" ? undefined : installmentsOf(x) > 1 ? `${installmentsOf(x)}개월` : "일시불"),
    merchant: () => x.memo.trim(),
  };
  const out = (x.review ?? []).map((f) => {
    const v = value[f]?.();
    return v ? `${REVIEW_LABEL[f]} ${v}` : null;
  });
  return out.length && out.every((v) => v !== null) ? out : null;
}

/** 홈 카드값 한 줄. 이번 달 결제가 없으면 다음 결제분, 둘 다 없으면 null */
export function billNote(bills: CardBill[], month: string, today: string): { title: string; sub: string; soon: boolean; amount: number; wedding: number } | null {
  const due = bills.filter((b) => b.dueAmount > 0);
  if (!due.length) {
    const amount = sum(bills, (b) => b.usingAmount);
    return amount > 0 ? { title: "다음 카드값", sub: "이번 달 결제 없음", soon: false, amount, wedding: sum(bills, (b) => b.usingWedding) } : null;
  }
  const base = { title: `${Number(month.slice(5))}월 카드값`, amount: sum(due, (b) => b.dueAmount), wedding: sum(due, (b) => b.dueWedding), soon: false };
  const dates = [...new Set(due.flatMap((b) => b.dueDate ?? []))].sort();
  if (!dates.length) return { ...base, sub: "결제일 미지정" };
  const left = dates.filter((d) => d >= today);
  if (!left.length) return { ...base, sub: `${monthDay(dates.at(-1)!)} 출금` };
  const days = Math.round((parseYmd(left[0]).getTime() - parseYmd(today).getTime()) / 86_400_000);
  const when = days === 0 ? "오늘" : monthDay(left[0]);
  return { ...base, soon: days <= 3, sub: `${when}${left.length > 1 ? "부터" : ""} 출금 예정` };
}
