import { addMonths, allowanceStatus, nameOf, periodOf, type MonthSpending } from "./calc";
import { monthDay } from "./format";
import type { Data, Owner, Person, Spending } from "./types";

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

type Range = { start: string; last: string };

/** 이번 달과 지난달에서 견줄 날짜 — 가계부 시작일부터 두 기간에 모두 있는 날 수만큼. 아직 시작하지 않은 달이면 null */
export function comparableRanges(month: string, cycleStart: number, today: string): { current: Range; previous: Range } | null {
  const current = periodOf(month, cycleStart);
  const previous = periodOf(addMonths(month, -1), cycleStart);
  const dayCount = Math.min(
    1 + (Date.parse(today) - Date.parse(current.start)) / DAY,
    (Date.parse(current.end) - Date.parse(current.start)) / DAY,
    (Date.parse(previous.end) - Date.parse(previous.start)) / DAY,
  );
  if (dayCount <= 0) return null;
  const range = (start: string): Range => ({ start, last: new Date(Date.parse(start) + (dayCount - 1) * DAY).toISOString().slice(0, 10) });
  return { current: range(current.start), previous: range(previous.start) };
}

const within = (rows: MonthSpending[], r: Range) => rows.filter((x) => x.date >= r.start && x.date <= r.last);

export interface UseRow {
  /** 주소에 남기는 이름: 분류 id, 미분류는 none, 용돈은 a·b */
  key: string;
  owner: Owner;
  name: string;
  budget: number;
  spent: number;
  /** 지난달 같은 날까지와의 차이. 지난달 그때까지 기록이 없으면 null */
  change: number | null;
  /** 예산과 견주지 않는 까닭 */
  note?: string;
}

/** 이 기록이 드는 줄 — 분류 줄과 아래 기록이 같은 기준을 쓴다 */
export function lineOf(data: Pick<Data, "categories">, row: Pick<Spending, "owner" | "category_id">): string {
  if (row.owner !== "joint") return row.owner;
  return data.categories.some((c) => c.id === row.category_id) ? row.category_id! : "none";
}

/** 어디에 썼나요 — 공동 분류와 두 사람 용돈을 한 목록으로. 줄을 모두 더하면 그달에 쓴 돈 전부다 */
export function ledgerUse(data: Data, month: string, today: string, rows: MonthSpending[], previousRows: MonthSpending[]): UseRow[] {
  const s = data.settings;
  const ranges = comparableRanges(month, s.cycle_start, today);
  const byKey = (list: MonthSpending[]) => {
    const out = new Map<string, number>();
    for (const r of list) out.set(lineOf(data, r), (out.get(lineOf(data, r)) ?? 0) + r.amount);
    return out;
  };
  const spent = byKey(rows);
  const now = byKey(ranges ? within(rows, ranges.current) : []);
  const before = byKey(ranges ? within(previousRows, ranges.previous) : []);
  const change = (key: string) => (before.has(key) ? (now.get(key) ?? 0) - before.get(key)! : null);
  const row = (key: string, owner: Owner, name: string, budget: number, note?: string): UseRow => ({ key, owner, name, budget, spent: spent.get(key) ?? 0, change: change(key), note });
  const ledger = periodOf(month, s.cycle_start);
  const joint = [...data.categories].sort((a, b) => a.sort - b.sort).map((c) => row(c.id, "joint", c.name, c.budget));
  if (spent.has("none") || before.has("none")) joint.push(row("none", "joint", "미분류", 0));
  const people = (["a", "b"] as const).map((p) => {
    const status = allowanceStatus(data, month, p, today);
    const same = status.period.start === ledger.start && status.period.last === ledger.last;
    return row(p, p, `${nameOf(s, p)} 용돈`, same ? status.budget : 0, same ? undefined : `용돈 기간은 ${monthDay(status.period.start)}부터`);
  });
  return [...joint, ...people].sort((a, b) => b.spent - a.spent);
}

export const isOver = (r: UseRow) => r.budget > 0 && r.spent > r.budget;

/** 처음에 보일 줄 — 많이 쓴 네 개와, 그 밖에 예산을 넘은 것 */
export const topUse = (rows: UseRow[], count = 4) => rows.filter((r, i) => (i < count && r.spent > 0) || isOver(r));

/** 확인 창에서 물을 수 있는 것. 나머지(가게 이름·할부·취소·중복)는 기록을 열거나 여러 건을 견줘야 한다 */
export const canAsk = (x: Spending) => Boolean(x.review?.length) && x.review!.every((f) => f === "owner" || f === "category" || f === "card");

/** 확인한 기록. 카드를 바꾸면 낸 사람도 그 카드 주인을 따르고(공동 카드는 나), 내 돈이 되면 공동 행사와의 연결을 푼다 — 기록 창의 저장과 같은 규칙 */
export function reviewedRow(data: Pick<Data, "accounts">, me: Person, x: Spending, next: Pick<Spending, "owner" | "category_id" | "account_id">): Spending {
  const card = data.accounts.find((a) => a.id === next.account_id);
  const paid_by = next.account_id === x.account_id ? x.paid_by : card && card.owner !== "joint" ? card.owner : me;
  return { ...x, ...next, paid_by, ...(next.owner !== "joint" && x.event_id ? { event_id: null } : {}), review: [] };
}
