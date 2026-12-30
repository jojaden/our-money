// 플랜과 기록에서 이체 목록, 카드값, 정산, 예산 사용을 계산한다.
// 화면에 보이는 모든 합계는 여기서 행(row)을 더해서 만든다.

import type {
  Account,
  CalEvent,
  Check,
  CheckKind,
  Data,
  Group,
  Method,
  Month,
  MonthInflow,
  MonthItem,
  Owner,
  Person,
  PlanItem,
  Settings,
  Spending,
} from "./types";
import { GROUP_ORDER } from "./types";
import { pad, parseYmd, ymd } from "./format";
import { isHoliday } from "./holidays";

/* ---------- 기간 ---------- */

export function addMonths(key: string, n: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** 날짜가 속한 가계부 월. cycle_start 가 25면 10/25 은 11월이다. */
export function monthOf(date: string, cycleStart: number): string {
  const d = parseYmd(date);
  const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  if (cycleStart > 1 && d.getDate() >= cycleStart) return addMonths(key, 1);
  return key;
}

export function currentMonth(cycleStart: number, today = ymd(new Date())): string {
  return monthOf(today, cycleStart);
}

/** [start, end) — end 는 다음 기간의 첫날 */
export function periodOf(key: string, cycleStart: number): { start: string; end: string; last: string } {
  const [y, m] = key.split("-").map(Number);
  const start = cycleStart > 1 ? new Date(y, m - 2, cycleStart) : new Date(y, m - 1, 1);
  const end = cycleStart > 1 ? new Date(y, m - 1, cycleStart) : new Date(y, m, 1);
  const last = new Date(end.getTime() - 86_400_000);
  return { start: ymd(start), end: ymd(end), last: ymd(last) };
}

export function inPeriod(date: string, p: { start: string; end: string }): boolean {
  return date >= p.start && date < p.end;
}

/** key 달의 day 일 (그 달에 없는 날이면 말일) */
function onDay(key: string, day: number): string {
  const [y, m] = key.split("-").map(Number);
  return ymd(new Date(y, m - 1, Math.min(day, new Date(y, m, 0).getDate())));
}

/** 한 달을 나누는 방법: 시작일 하나로 나누거나(dayCycle) 그 사람의 월급날로 나눈다(salaryCycle) */
export interface Cycle {
  period(key: string): { start: string; end: string; last: string };
  monthOf(date: string): string;
}

export function dayCycle(start: number): Cycle {
  if (start <= 28) return { period: (key) => periodOf(key, start), monthOf: (date) => monthOf(date, start) };
  // 29~31일 시작(카드 이용기간): 그 날이 없는 달은 말일부터 — 31일 시작이면 12월 기간은 11/30 ~ 12/30
  const period = (key: string) => {
    const end = onDay(key, start);
    const e = parseYmd(end);
    return { start: onDay(addMonths(key, -1), start), end, last: ymd(new Date(e.getFullYear(), e.getMonth(), e.getDate() - 1)) };
  };
  return { period, monthOf: (date) => (date >= onDay(date.slice(0, 7), start) ? addMonths(date.slice(0, 7), 1) : date.slice(0, 7)) };
}

function cycleFrom(c: number | Cycle): Cycle {
  return typeof c === "number" ? dayCycle(c) : c;
}

/** 기간 중 오늘까지 지난 비율 (0~1) 과 남은 일수 */
export function periodProgress(key: string, c: number | Cycle, today = ymd(new Date())) {
  const p = cycleFrom(c).period(key);
  const s = parseYmd(p.start).getTime();
  const e = parseYmd(p.end).getTime();
  const t = parseYmd(today).getTime();
  const total = Math.round((e - s) / 86_400_000);
  if (t < s) return { ratio: 0, daysLeft: total, total, state: "future" as const };
  if (t >= e) return { ratio: 1, daysLeft: 0, total, state: "past" as const };
  const elapsed = Math.round((t - s) / 86_400_000) + 1;
  return { ratio: elapsed / total, daysLeft: total - elapsed + 1, total, state: "current" as const };
}

/** 그 달의 특정 일자 (결제일 등). 기간 안의 날짜로 맞춘다. */
export function dateInMonth(key: string, day: number, cycleStart: number): string {
  const p = periodOf(key, cycleStart);
  const [y, m] = key.split("-").map(Number);
  // 31일처럼 그달에 없는 날은 그달 마지막 날 (11월 31일 → 11월 30일)
  const on = (yy: number, mm: number) => ymd(new Date(yy, mm - 1, Math.min(day, new Date(yy, mm, 0).getDate())));
  // 기간이 전달 후반부터 시작하면 결제일이 전달에 있을 수 있다.
  const inThis = on(y, m);
  if (inPeriod(inThis, p)) return inThis;
  const inPrev = on(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1);
  if (inPeriod(inPrev, p)) return inPrev;
  return inThis;
}

/* ---------- 사람과 비율 ---------- */

/**
 * 화면에 쓰는 두 사람 이름을 로그인한 계정(users)의 이름으로 맞춘다.
 * 아직 로그인하지 않았거나 이름이 비어 있는 사람은 settings 의 이름을 그대로 쓴다.
 */
export function withUserNames(data: Data): Data {
  const nameFor = (p: Person) => data.users.find((u) => u.person === p)?.name.trim() ?? "";
  const a = nameFor("a") || data.settings.name_a;
  const b = nameFor("b") || data.settings.name_b;
  if (a === data.settings.name_a && b === data.settings.name_b) return data;
  return { ...data, settings: { ...data.settings, name_a: a, name_b: b } };
}

export function nameOf(s: Settings, o: Owner): string {
  if (o === "a") return s.name_a || "A";
  if (o === "b") return s.name_b || "B";
  return "공동";
}

export function other(p: Person): Person {
  return p === "a" ? "b" : "a";
}

type Funded = Pick<MonthItem, "payer" | "pair_id" | "funded_by" | "repay_in">;

/** 실제로 낼 사람: 정했으면 그 사람(funded_by), 아니면 payer — 공동이면 비율로 나눈다. 나눠 낸 줄은 줄마다 정해진 사람 */
export function fundOf(i: Funded): Owner {
  return i.pair_id ? i.payer : (i.funded_by ?? i.payer);
}

/** 갚기로 하고 대신 내는 항목 — 025 의 funded_by 를 지우면 repay_in 은 뜻이 없다 */
function repayIn(i: Funded): 0 | 1 | null {
  return i.funded_by && !i.pair_id && i.payer !== "joint" && i.funded_by !== i.payer ? i.repay_in ?? null : null;
}

/** 갚기로 한 항목은 비율을 정할 때 주인이 낸 것으로 본다 — 내준 사람 몫으로 보면 공동비 몫이 움직여 갚아도 원래대로 맞지 않는다 */
function ownerForRatio(i: Funded): Owner {
  return repayIn(i) === null ? fundOf(i) : i.payer;
}

/** 이번 달만 옮겨 두는 돈(더 들어온 돈·남는 돈 둘 곳)의 항목 id. 다른 달로 가져오지 않는다 */
export const stashId = (month: string, key: string) => `${month}:stash-${key}`;

function isStash(i: Partial<Pick<MonthItem, "id" | "plan_item_id">>): boolean {
  return !i.plan_item_id && Boolean(i.id?.includes(":stash-"));
}

/**
 * 이 사람이 내는 개인 고정비·저축 — '남는 돈 비율'에서 월급에서 먼저 빼는 몫.
 * 누구 것이 개인이고(공동·나눠 낸 항목은 빼고) 이 사람이 내는 것: 상대의 개인 항목을 대신 내면 내 몫이다.
 * 이번 달만 옮겨 두는 돈은 뺀다 — 상여금이나 남는 돈을 어디에 두는지로 공동비 비율이 움직이면 안 된다.
 */
export function personalOf(items: (Funded & Pick<MonthItem, "group" | "amount"> & Partial<Pick<MonthItem, "id" | "plan_item_id">>)[], p: Person): number {
  return sum(items.filter((i) => i.payer !== "joint" && !i.pair_id && !isStash(i) && ownerForRatio(i) === p && (i.group === "fixed" || i.group === "saving")), (i) => i.amount);
}

/** 이 사람이 맡아 다 내는 공동 항목 (어느 종류든) — 남는 돈 비율에서 이것도 먼저 뺀다 */
export function assignedJointOf(items: (Funded & Pick<MonthItem, "amount">)[], p: Person): number {
  return sum(items.filter((i) => i.payer === "joint" && !i.pair_id && i.funded_by === p), (i) => i.amount);
}

/**
 * A 가 공동비용을 부담하는 비율 (0~1).
 * - fixed: 정한 비율 / income: 그달 월급 비율
 * - residual: 그달 월급에서 개인 몫(personalOf)을 뺀 남는 돈의 비율. 항목을 바꾸면 바로 따라 바뀐다.
 *   남는 돈이 0 아래면 0 으로 보고, 둘 다 0 이면 월급 비율로
 */
export function ratioA(
  s: Settings,
  m: Pick<Month, "income_a" | "income_b"> | null,
  items: (Funded & Pick<MonthItem, "group" | "amount"> & Partial<Pick<MonthItem, "id" | "plan_item_id">>)[],
): number {
  if (s.split_mode === "residual" && m) {
    const a = Math.max(0, m.income_a - personalOf(items, "a") - assignedJointOf(items, "a"));
    const b = Math.max(0, m.income_b - personalOf(items, "b") - assignedJointOf(items, "b"));
    if (a + b > 0) return a / (a + b);
  }
  if ((s.split_mode === "income" || s.split_mode === "residual") && m) {
    const total = m.income_a + m.income_b;
    if (total > 0) return m.income_a / total;
  }
  return Math.min(100, Math.max(0, s.ratio_a)) / 100;
}

/** 공동 금액을 두 사람 몫으로 나눈다. A 몫을 원 단위로 반올림하고 나머지는 B 몫 — 금액은 천·만 원 단위로 끊지 않는다(사용자 결정 2026-12-18) */
export function split(amount: number, rA: number): { a: number; b: number } {
  const a = Math.round(amount * rA);
  return { a, b: amount - a };
}

/** 이 사람이 월급날 내는 금액 (이체 기준) */
export function shareOf(item: Funded & Pick<MonthItem, "amount" | "month">, person: Person, rA: number): number {
  return partOf(item, fundOf(item), person, rA);
}

/** 이 사람이 그달에 실제로 부담하는 금액 (남는 돈 기준): 같은 달에 갚기로 했으면 처음부터 주인 몫이다 */
export function burdenOf(item: Funded & Pick<MonthItem, "amount" | "month">, person: Person, rA: number): number {
  return partOf(item, repayIn(item) === 0 ? item.payer : fundOf(item), person, rA);
}

function partOf(item: Pick<MonthItem, "amount">, f: Owner, person: Person, rA: number): number {
  if (f === person) return item.amount;
  if (f === "joint") return split(item.amount, rA)[person];
  return 0;
}

export function salaryAccount(s: Settings, p: Person): string | null {
  return p === "a" ? s.salary_account_a : s.salary_account_b;
}

/** 이 사람의 한 달 시작일 (1~28). 따로 정하지 않았으면(migrations/017 전 포함) 공동 기준 */
export function cycleOf(s: Settings, p: Person): number {
  return (p === "a" ? s.cycle_start_a : s.cycle_start_b) ?? s.cycle_start;
}

/** 이 사람의 용돈·내 지출을 세는 한 달: 월급 달을 정했으면 월급 기간(salaryCycle), 아니면 사람별(없으면 공동) 시작일 */
export function personCycle(s: Settings, p: Person): Cycle {
  return paydayNextOf(s, p) === null ? dayCycle(cycleOf(s, p)) : salaryCycle(s, p);
}

/** 이 사람이 공동 기준과 다른 한 달을 쓰는가 */
function ownCycle(s: Settings, p: Person): boolean {
  return paydayNextOf(s, p) !== null || cycleOf(s, p) !== s.cycle_start;
}

/**
 * 공동 달 month 에 맞는 이 사람의 달(키). 공동 기준과 한 달이 다르면 기간이 엇갈려 1:1 로 맞지 않으므로,
 * 오늘이 든 공동 달과 오늘이 든 개인 달의 차이만큼 옮긴다 — 지금 달을 보면 늘 오늘이 든 개인 기간이고, 달을 넘기면 함께 넘어간다.
 */
export function personalMonth(s: Settings, month: string, p: Person, today = ymd(new Date())): string {
  if (!ownCycle(s, p)) return month;
  const cur = currentMonth(s.cycle_start, today);
  const live = personCycle(s, p).monthOf(today);
  // 월급 달을 정했으면(023) 달 이름이 곧 월급의 플랜 달이라 그대로 — 지금 달만 오늘이 든 월급 기간 (12/24 현빈: 12월·1월 화면 모두 1월 월급 기간)
  if (paydayNextOf(s, p) !== null) return month === cur ? live : month;
  return addMonths(month, monthsBetween(cur, live));
}

/**
 * 이 사람의 그날(date)이 드는 개인 기간에 맞는 공동 달 — personalMonth 의 반대 (지출 한 건이 어느 달 용돈에서 빠지는지).
 * 월급 달을 정했으면 그 월급의 플랜 달, 오늘이 든 기간이면 지금 달. 지금 달 이름이지만 지금 기간이 아닌 기간은 그 달 그대로 (드묾)
 */
export function sharedMonthOf(s: Settings, date: string, p: Person, today = ymd(new Date())): string {
  if (!ownCycle(s, p)) return monthOf(date, s.cycle_start);
  const cur = currentMonth(s.cycle_start, today);
  const live = personCycle(s, p).monthOf(today);
  const key = personCycle(s, p).monthOf(date);
  if (paydayNextOf(s, p) !== null) return key === live ? cur : key;
  return addMonths(key, -monthsBetween(cur, live));
}

/** 이 사람의 월급날 (1~31). 사람별 월급날이 없으면(migrations/006 전) 예전 공통 월급날 */
export function paydayOf(s: Settings, p: Person): number {
  return (p === "a" ? s.payday_a : s.payday_b) ?? s.payday;
}


/** 쉬는 날이면 그 앞 영업일: 주말은 늘, 공휴일은 holidays 일 때만 (설·추석처럼 이어진 연휴는 그 전날까지 거슬러 간다). Calc.kt 와 같다 */
export function businessDayOnOrBefore(date: string, holidays: boolean): string {
  let d = parseYmd(date);
  for (;;) {
    const day = d.getDay();
    if (day !== 0 && day !== 6 && !(holidays && isHoliday(ymd(d)))) return ymd(d);
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
  }
}

/** 이 사람의 월급이 쉬는 날(주말·공휴일)이면 앞 영업일에 들어오는가 (018 전·비워 두면 그렇다고 본다). 끄면 정한 날짜 그대로 */
export function holidayShiftOf(s: Settings, p: Person): boolean {
  return (p === "a" ? s.payday_holiday_a : s.payday_holiday_b) ?? true;
}

/** 이 사람의 월급이 다음 달 플랜에 드는가 (migrations/023). null 이면 정하지 않음 — 예전대로 공동 기간 안의 월급날 */
export function paydayNextOf(s: Settings, p: Person): boolean | null {
  return (p === "a" ? s.payday_next_a : s.payday_next_b) ?? null;
}

/**
 * 플랜 달 month 에 드는 이 사람의 월급날 (주말·공휴일로 당기기 전).
 * 다음 달 플랜이면 전 달력 달의 월급날(12월 플랜 ← 11/25), 받은 달이면 그 달력 달(12월 플랜 ← 12/5)
 */
export function paydayNominal(month: string, s: Settings, p: Person): string {
  const next = paydayNextOf(s, p);
  if (next === null) return dateInMonth(month, paydayOf(s, p), s.cycle_start);
  return onDay(next ? addMonths(month, -1) : month, paydayOf(s, p));
}

/** 플랜 달 month 에 드는 이 사람의 월급날 (YYYY-MM-DD). holidayShiftOf 면 주말·공휴일일 때 월급이 실제로 들어오는 앞 영업일, 아니면 정한 날짜 그대로. Calc.kt 와 같다 */
export function paydayDate(month: string, s: Settings, p: Person): string {
  const nominal = paydayNominal(month, s, p);
  return holidayShiftOf(s, p) ? businessDayOnOrBefore(nominal, true) : nominal;
}

/** 이 사람의 월급 기간: 그 플랜 달 월급날부터 다음 달 월급날 전날까지. 그 월급으로 한 달을 보낸다 */
export function salaryCycle(s: Settings, p: Person): Cycle {
  const period = (key: string) => {
    const start = paydayDate(key, s, p);
    const end = paydayDate(addMonths(key, 1), s, p);
    const e = parseYmd(end);
    return { start, end, last: ymd(new Date(e.getFullYear(), e.getMonth(), e.getDate() - 1)) };
  };
  return {
    period,
    monthOf: (date) => {
      let key = addMonths(date.slice(0, 7), paydayNextOf(s, p) ? 1 : 0);
      while (date < period(key).start) key = addMonths(key, -1);
      while (date >= period(key).end) key = addMonths(key, 1);
      return key;
    },
  };
}

export function accountMap(accounts: Account[]): Map<string, Account> {
  return new Map(accounts.map((a) => [a.id, a]));
}

/** 이 항목의 돈이 결제일에 있어야 하는 계좌 */
export function destinationOf(item: Pick<MonthItem, "method" | "card_id" | "account_id">, accounts: Map<string, Account>): string | null {
  if (item.method === "card_auto" && item.card_id) {
    return accounts.get(item.card_id)?.billing_account_id ?? item.account_id;
  }
  return item.account_id;
}

/** 돈이 나가는 곳: 방식 · 카드 · 통장 */
export interface PaySource {
  method: Method;
  card_id: string | null;
  account_id: string | null;
}

type Sourced = Pick<MonthItem, "method" | "card_id" | "account_id"> & Partial<Pick<MonthItem, "method_b" | "card_id_b" | "account_id_b">>;

/**
 * 이 사람 몫이 나가는 곳. 비율로 나누는 공동 항목에서 B 몫만 따로 정했으면(method_b, migrations/027) B 몫은 그곳,
 * 그 밖에는 항목의 곳 하나가 두 사람 몫 모두의 나가는 곳이다
 */
export function sourceFor(item: Sourced & Partial<Pick<MonthItem, "payer" | "pair_id" | "funded_by">>, p: Person): PaySource {
  // 비율로 나누는 공동 항목에만 있는 칸이다 (DB CHECK 와 같다) — 누가 낼지·직접 나누기로 바뀐 뒤 남은 값은 쓰지 않는다
  if (p === "b" && item.method_b && (item.payer ?? "joint") === "joint" && !item.pair_id && !item.funded_by) return { method: item.method_b, card_id: item.card_id_b ?? null, account_id: item.account_id_b ?? null };
  return { method: item.method, card_id: item.card_id, account_id: item.account_id };
}

/** sourceFor 의 반대: 이 사람 몫의 나가는 곳을 바꾼 항목. B 몫을 따로 정한 항목이면 B 칸을, 아니면 항목의 곳 하나를 바꾼다 */
export function withSource<T extends Sourced & Partial<Pick<MonthItem, "payer" | "pair_id" | "funded_by">>>(item: T, p: Person, src: PaySource): T {
  return p === "b" && item.method_b && (item.payer ?? "joint") === "joint" && !item.pair_id && !item.funded_by ? { ...item, method_b: src.method, card_id_b: src.card_id, account_id_b: src.account_id } : { ...item, ...src };
}

/** B 몫의 나가는 곳을 비운다 (공동 항목을 한 사람이 내기로 하거나 직접 나누면 쓰지 않는다 — 027 전 DB 의 줄에는 칸이 없어 그대로 둔다) */
export function clearSecond<T extends Sourced>(item: T): T {
  return item.method_b === undefined ? item : { ...item, method_b: null, card_id_b: null, account_id_b: null };
}

/* ---------- 월 데이터 ---------- */

export function itemsOf(data: Data, month: string): MonthItem[] {
  return data.month_items.filter((i) => !i.skipped)
    .filter((i) => i.month === month)
    .sort((x, y) => GROUP_ORDER.indexOf(x.group) - GROUP_ORDER.indexOf(y.group) || x.sort - y.sort);
}

export function monthRow(data: Data, month: string): Month | null {
  return data.months.find((m) => m.id === month) ?? null;
}

export function incomeOf(m: Month | null): number {
  if (!m) return 0;
  return m.income_a + m.income_b + m.extra_income;
}

export function groupTotals(items: MonthItem[]): Record<Group, number> {
  const t: Record<Group, number> = { fixed: 0, living: 0, allowance: 0, saving: 0 };
  for (const i of items) t[i.group] += i.amount;
  return t;
}

export interface Lane {
  person: Person;
  income: number;
  byGroup: Record<Group, number>;
  /** 공동 부담 몫 (그룹 무관) */
  jointShare: number;
  allocated: number;
  /** 월급 말고 들어온 돈 (더 들어온 돈·저축에서 꺼낸 돈) */
  inflow: number;
  /** 지난달에 대신 내준 돈을 돌려받는 금액 / 지난달에 상대가 내준 돈을 갚는 금액 */
  receive: number;
  repay: number;
  left: number;
}

/** 월급·플랜 항목 밖에서 오가는 돈 — flowsOf() */
export type Flows = Record<Person, Pick<Lane, "inflow" | "receive" | "repay">>;

/** 사람별로 월급이 어디에 쓰이는지 */
export function lanes(s: Settings, m: Month | null, items: MonthItem[], flows?: Flows): Lane[] {
  const rA = ratioA(s, m, items);
  return (["a", "b"] as Person[]).map((p) => {
    const byGroup: Record<Group, number> = { fixed: 0, living: 0, allowance: 0, saving: 0 };
    let jointShare = 0;
    for (const i of items) {
      const v = burdenOf(i, p, rA);
      byGroup[i.group] += v;
      // 나눠 낸 공동 항목의 내 몫도 공동 부담이다
      if (i.payer === "joint" || i.pair_id) jointShare += v;
    }
    const allocated = GROUP_ORDER.reduce((sum, g) => sum + byGroup[g], 0);
    const income = m ? (p === "a" ? m.income_a : m.income_b) : 0;
    const { inflow, receive, repay } = flows?.[p] ?? { inflow: 0, receive: 0, repay: 0 };
    return { person: p, income, byGroup, jointShare, allocated, inflow, receive, repay, left: income + inflow + receive - repay - allocated };
  });
}

/** 상대가 대신 내준 돈을 이 달에 갚는 것 — 같은 달에 갚기로 한 이달 항목 + 다음 달에 갚기로 한 지난달 항목 */
export interface Repay {
  item: MonthItem;
  /** 갚는 사람(항목 주인) */
  from: Person;
  to: Person;
  amount: number;
}

export function repaysOf(data: Data, month: string): Repay[] {
  const of = (m: string, when: 0 | 1) =>
    itemsOf(data, m)
      .filter((i) => repayIn(i) === when)
      .map((item) => ({ item, from: item.payer as Person, to: item.funded_by as Person, amount: item.amount }));
  // 가운데 달을 만들지 않고 건너뛰었으면 그다음에 만든 달에서 갚는다
  const before = (monthRow(data, month) && latestMonthBefore(data, month)) || addMonths(month, -1);
  return [...of(before, 1), ...of(month, 0)].filter((r) => r.amount > 0);
}

/** 030 전에 기기에 저장해 둔 내용(SNAPSHOT_KEY)에는 이 표가 없다 */
function inflowRows(data: Data): MonthInflow[] {
  return data.month_inflows ?? [];
}

export function inflowsOf(data: Data, month: string): MonthInflow[] {
  return inflowRows(data).filter((f) => f.month === month);
}

export function flowsOf(data: Data, month: string): Flows {
  // 같은 달에 갚는 돈은 burdenOf 가 이미 주인 몫으로 셌다
  const repays = repaysOf(data, month).filter((r) => r.item.month !== month);
  const inflows = inflowsOf(data, month);
  const of = (p: Person) => ({
    inflow: sum(inflows.filter((f) => f.person === p), (f) => f.amount),
    receive: sum(repays.filter((r) => r.to === p), (r) => r.amount),
    repay: sum(repays.filter((r) => r.from === p), (r) => r.amount),
  });
  return { a: of("a"), b: of("b") };
}

/* ---------- 이체 ---------- */

export interface TransferPart {
  item: MonthItem;
  amount: number;
}

export interface Transfer {
  id: string;
  /** 월급통장을 정하지 않았으면 null (체크에 '계좌 미지정'으로) */
  from: string | null;
  /** 나가는 곳을 정하지 않았으면 null */
  to: string | null;
  person: Person;
  amount: number;
  parts: TransferPart[];
  /** 이 이체로 채워야 하는 가장 이른 결제일 (없으면 null) */
  dueDay: number | null;
  /** 남의 개인 항목을 대신 내는 몫의 앞 단계: 도착이 그 항목 주인의 월급통장이다 (주인이 거기서 항목의 나가는 곳으로 옮기는 건 주인의 이체) */
  viaSalaryOf?: Person;
}

export interface TransferIssue {
  item: MonthItem;
  reason: "no-destination" | "no-salary-account";
}

/**
 * 월급 통장에서 각 항목의 돈이 있어야 하는 계좌로 옮길 금액을 모은다.
 * 같은 (출발, 도착) 쌍은 한 줄로 합친다.
 * 나가는 곳이나 월급통장을 정하지 않은 항목도 빼지 않고 그쪽을 null('계좌 미지정')로 둔 이체에 넣는다 —
 * 체크에 남아 손으로 표시할 수 있게. 무엇이 빠졌는지는 issues 로 따로 알린다(어디서 고칠지 다르다).
 */
export function transfersOf(
  s: Settings,
  m: Month | null,
  items: MonthItem[],
  accounts: Account[],
): { transfers: Transfer[]; issues: TransferIssue[] } {
  const rA = ratioA(s, m, items);
  const acc = accountMap(accounts);
  const map = new Map<string, Transfer>();
  const issues: TransferIssue[] = [];
  const noDest = new Set<MonthItem>();
  const shared = s.salary_account_a !== null && s.salary_account_a === s.salary_account_b;

  // p 가 자기 월급통장(from)에서 to 로 amount 를 옮긴다. 같은 (출발, 도착) 쌍은 한 줄로 합친다
  const move = (p: Person, from: string | null, to: string | null, item: MonthItem, amount: number, viaSalaryOf?: Person) => {
    if (!from) issues.push({ item, reason: "no-salary-account" });
    if (from && from === to) return;
    // 두 사람이 같은 월급통장을 쓰거나 월급통장을 몰라도 섞이지 않게 사람별로 나눈다
    const id = shared || !from ? `${from ?? "none"}>${to ?? "none"}:${p}` : `${from}>${to ?? "none"}`;
    const t = map.get(id) ?? { id, from, to, person: p, amount: 0, parts: [], dueDay: null, ...(viaSalaryOf ? { viaSalaryOf } : {}) };
    t.amount += amount;
    t.parts.push({ item, amount });
    if (item.due_day && (t.dueDay === null || item.due_day < t.dueDay)) t.dueDay = item.due_day;
    map.set(id, t);
  };

  for (const item of items) {
    const owner = item.payer;
    for (const p of ["a", "b"] as Person[]) {
      const amount = shareOf(item, p, rA);
      if (amount <= 0) continue;
      const to = destinationOf(sourceFor(item, p), acc);
      if (!to && !noDest.has(item)) {
        noDest.add(item);
        issues.push({ item, reason: "no-destination" });
      }
      if (owner !== "joint" && !item.pair_id && owner !== p) {
        // 남의 개인 항목을 대신 내면: 내 월급통장 → 주인 월급통장 (내 이체), 주인이 거기서 항목의 나가는 곳으로 (주인 이체)
        const home = salaryAccount(s, owner);
        move(p, salaryAccount(s, p), home, item, amount, owner);
        move(owner, home, to, item, amount);
      } else {
        move(p, salaryAccount(s, p), to, item, amount);
      }
    }
  }
  const order = (t: Transfer) => (t.person === "a" ? 0 : 1);
  const transfers = [...map.values()].sort((x, y) => order(x) - order(y) || y.amount - x.amount);
  return { transfers, issues };
}

/** 체크 하나로 끝내는 이체 — 급한 몫을 떼어 냈으면 같은 이체가 두 줄이 된다 */
export interface TransferStep {
  /** 체크 id */
  id: string;
  kind: "transfer" | "move";
  transfer: Transfer;
  /** 월급날보다 먼저 나가서 지난 월급에서 미리 옮겨야 한다 */
  early: boolean;
}

/**
 * 그달 이체를 체크할 단위로. 월급날보다 먼저 나가는 항목이 섞여 있으면 그 몫만 '미리 옮기기'로 떼어 낸다
 * (하나가 급하다고 같은 통장으로 갈 돈을 다 미리 옮기게 하지 않는다).
 * 지난 달과 이미 한 번에 체크한 이체는 나누지 않는다 — 끝낸 기록이 바뀌지 않게.
 */
export function transferSteps(data: Data, month: string, today = ymd(new Date())): TransferStep[] {
  const s = data.settings;
  const open = month >= currentMonth(s.cycle_start, today);
  return transfersOf(s, monthRow(data, month), itemsOf(data, month), data.accounts).transfers.flatMap((t): TransferStep[] => {
    const payday = paydayDate(month, s, t.person);
    const isEarly = (day: number | null) => day !== null && dateInMonth(month, day, s.cycle_start) < payday;
    const id = checkId("transfer", month, t.id);
    const whole: TransferStep = { id, kind: "transfer", transfer: t, early: isEarly(t.dueDay) };
    const pick = (early: boolean): Transfer => {
      const parts = t.parts.filter((p) => isEarly(p.item.due_day) === early);
      const days = parts.flatMap((p) => (p.item.due_day ? [p.item.due_day] : []));
      return { ...t, parts, amount: sum(parts, (p) => p.amount), dueDay: days.length ? Math.min(...days) : null };
    };
    const [first, rest] = [pick(true), pick(false)];
    const earlyId = checkId("move", month, `e:${t.id}`);
    if (first.parts.length === 0) return [whole];
    // 미리 옮긴 뒤 나머지 항목이 빠졌으면 그 체크를 이어 쓴다 — 같은 돈을 다시 보내라고 하지 않게
    if (rest.parts.length === 0) return [findCheck(data.checks, earlyId) ? { ...whole, id: earlyId, kind: "move" } : whole];
    const done = findCheck(data.checks, id);
    const parted = findCheck(data.checks, earlyId) || (open && (!done || done.amount === rest.amount));
    return parted ? [{ id: earlyId, kind: "move", transfer: first, early: true }, { id, kind: "transfer", transfer: rest, early: false }] : [whole];
  });
}

/** 이체 말고 두 사람·통장 사이에 오가는 돈: 대신 내준 돈 갚기, 저축에서 꺼내기 */
export interface Move {
  /** 체크 id */
  id: string;
  kind: "repay" | "withdraw";
  /** 옮기는 사람 (이 사람의 월급날에) */
  person: Person;
  from: string | null;
  to: string | null;
  amount: number;
  /** 무엇 때문인지 (항목·꺼낸 돈 이름) */
  name: string;
  repay?: Repay;
  inflow?: MonthInflow;
}

export function movesOf(data: Data, month: string): Move[] {
  const s = data.settings;
  return [
    ...repaysOf(data, month).map((r): Move => ({ id: checkId("move", month, `r:${r.item.id}`), kind: "repay", person: r.from, from: salaryAccount(s, r.from), to: salaryAccount(s, r.to), amount: r.amount, name: r.item.name, repay: r })),
    ...inflowsOf(data, month)
      .filter((f) => f.kind === "withdraw")
      .map((f): Move => ({ id: checkId("move", month, `w:${f.id}`), kind: "withdraw", person: f.person, from: f.account_id, to: salaryAccount(s, f.person), amount: f.amount, name: f.name, inflow: f })),
    // 두 사람이 같은 월급통장을 쓰면 옮길 것이 없다
  ].filter((v) => v.from === null || v.from !== v.to);
}

export function checkId(kind: CheckKind, month: string, key = ""): string {
  if (kind === "move") return `m:${month}:${key}`;
  if (kind === "transfer") return `t:${month}:${key}`;
  if (kind === "card") return `c:${month}:${key}`;
  if (kind === "event") return `e:${month}:${key}`;
  return `s:${month}`;
}

export function findCheck(checks: Check[], id: string): Check | undefined {
  return checks.find((c) => c.id === id);
}

/* ---------- 지출 ---------- */

/** 그 달에 잡히는 지출 한 줄. 할부면 그 달 회차의 금액이고, 원래 기록은 inst.orig */
export interface MonthSpending extends Spending {
  inst?: { no: number; of: number; orig: Spending };
}

/** 할부 개월 (카드만, 1 = 일시불) */
export function installmentsOf(x: Pick<Spending, "pay_kind" | "installment_months">): number {
  return x.pay_kind === "card" ? Math.max(1, x.installment_months ?? 1) : 1;
}

/** 할부 no 회차(1부터)의 금액 — 매달 똑같이 나누고 남는 원은 첫 달에 */
export function installmentShare(amount: number, months: number, no: number): number {
  const base = Math.floor(amount / months);
  return no === 1 ? amount - base * (months - 1) : base;
}

/** key 달이 from 달보다 몇 달 뒤인지 */
function monthsBetween(from: string, key: string): number {
  return (Number(key.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(key.slice(5, 7)) - Number(from.slice(5, 7));
}

/** 날짜를 n달 뒤 같은 날로 (그 달에 없는 날이면 말일) */
function shiftMonths(date: string, n: number): string {
  const d = parseYmd(date);
  const first = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return ymd(new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), last)));
}

/**
 * 그 달 기간의 지출. 할부는 산 달부터 개월 수만큼 매달 나눈 금액이 그 달 지출이 된다
 * (예산·카드값·정산 모두 이 금액). 2회차부터는 산 날과 같은 날짜에 둔다.
 */
export function spendingsIn(data: Data, month: string, c: number | Cycle = data.settings.cycle_start): MonthSpending[] {
  return spreadIn(householdSpendings(data), month, cycleFrom(c));
}

function spreadIn(rows: Spending[], month: string, cy: Cycle): MonthSpending[] {
  const p = cy.period(month);
  const out: MonthSpending[] = [];
  for (const x of rows) {
    const n = installmentsOf(x);
    if (n === 1) {
      if (inPeriod(x.date, p)) out.push(x);
      continue;
    }
    const no = monthsBetween(cy.monthOf(x.date), month) + 1;
    if (no < 1 || no > n) continue;
    const at = no === 1 ? x.date : shiftMonths(x.date, no - 1);
    out.push({ ...x, date: inPeriod(at, p) ? at : p.start, amount: installmentShare(x.amount, n, no), inst: { no, of: n, orig: x } });
  }
  return out.sort((x, y) => (x.date === y.date ? y.created_at.localeCompare(x.created_at) : y.date.localeCompare(x.date)));
}

/** 결혼 준비로 옮긴 지출(migrations/031)을 뺀 가계 지출. 옮긴 줄은 지우지 않고 이어 두므로 가계 계산은 모두 이것을 거친다 */
export function householdSpendings(data: Pick<Data, "spendings" | "wedding_payments">): Spending[] {
  // 031 전 자료에는 표가 없다
  const moved = new Set((data.wedding_payments ?? []).flatMap((p) => p.spending_id ?? []));
  return moved.size ? data.spendings.filter((x) => !moved.has(x.id)) : data.spendings;
}

/** 카드로 낸 결혼 결제를 지출 모양으로 — 할부와 이용기간을 지출과 똑같이 나눠 카드값에 넣는다 */
function weddingCharges(data: Data): Spending[] {
  return (data.wedding_payments ?? []).flatMap((p) =>
    p.pay_kind === "card" && p.paid_on && p.paid_amount
      ? [{ id: p.id, date: p.paid_on, amount: p.paid_amount, category_id: null, pay_kind: "card" as const, account_id: p.account_id, owner: "joint" as const, paid_by: "a" as const, memo: p.name, created_at: p.created_at ?? "", installment_months: p.installment_months }]
      : [],
  );
}

/** 전체 기간에서 확인이 필요한 원거래. 할부도 구매 날짜와 전액으로 한 번만 표시한다. */
export function spendingsToReview(data: Pick<Data, "spendings" | "wedding_payments">): Spending[] {
  return householdSpendings(data)
    .filter((row) => row.review?.length)
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
}

export function sum<T>(rows: T[], f: (r: T) => number): number {
  return rows.reduce((acc, r) => acc + f(r), 0);
}

export interface LivingStatus {
  budget: number;
  spent: number;
  left: number;
  reserved: number;
  available: number;
  byKind: { card: number; cash: number; transfer: number };
  /** 오늘까지 써도 되는 금액 (기간 경과 비율 × 예산) */
  pace: number | null;
  daysLeft: number;
  perDay: number | null;
  /** 쓴 돈을 센 기간. 용돈은 그 사람의 한 달 시작일 기준이라 공동 기간과 다를 수 있다 */
  period: { start: string; last: string };
  /** 공동 기간과 다른 개인 기간인가 */
  own: boolean;
}

export function hasLivingReserve(event: CalEvent): event is CalEvent & { living_reserve: number } {
  return event.owner === "joint" && event.repeat === "none" && !event.todo && !event.dday && (event.living_reserve ?? 0) > 0;
}

/**
 * 예산 대비 사용. owner 가 joint 면 공동 생활비, 사람이면 그 사람의 용돈.
 * 지출의 비용귀속(owner)이 같은 기록을 더한다. 예산은 그 공동 달의 플랜에서, 용돈의 쓴 돈은 그 사람의 한 달 기준 기간에서 센다.
 * 월급 달을 정한 사람(migrations/023)의 용돈은 그 월급 기간의 플랜 달 예산이다 — 그 월급으로 보내는 한 달 (그 달이 아직 없으면 보는 달).
 */
export function budgetStatus(data: Data, month: string, owner: Owner, today = ymd(new Date())): LivingStatus {
  const s = data.settings;
  const person = owner === "joint" ? null : owner;
  const cy = person ? personCycle(s, person) : dayCycle(s.cycle_start);
  const key = person ? personalMonth(s, month, person, today) : month;
  // 다음 달 플랜에 드는 월급은 그 달이 열리기 전에 들어온다(12/24 월급 → 1월 플랜) — 아직 없으면 보는 달 예산으로
  const planMonth = person && paydayNextOf(s, person) !== null && monthRow(data, key) ? key : month;
  const items = itemsOf(data, planMonth).filter((i) =>
    owner === "joint" ? i.group === "living" : i.group === "allowance" && i.payer === owner,
  );
  const budget = sum(items, (i) => i.amount);
  const rows = spendingsIn(data, key, cy).filter((x) => x.owner === owner);
  const spent = sum(rows, (r) => r.amount);
  const byKind = {
    card: sum(rows.filter((r) => r.pay_kind === "card"), (r) => r.amount),
    cash: sum(rows.filter((r) => r.pay_kind === "cash"), (r) => r.amount),
    transfer: sum(rows.filter((r) => r.pay_kind === "transfer"), (r) => r.amount),
  };
  const prog = periodProgress(key, cy, today);
  const p = cy.period(key);
  const left = budget - spent;
  const reserves = new Map<string, number>();
  if (owner === "joint") {
    // 시작일이 속한 생활비 기간 한 곳에 예약을 잡고, 그 기간 예산에 이미 반영된 회차만 사용액에 넣는다.
    for (const event of data.events) {
      if (hasLivingReserve(event) && inPeriod(event.start_date, p)) reserves.set(event.id, event.living_reserve);
    }
    for (const row of rows) {
      if (!row.event_id) continue;
      const reserve = reserves.get(row.event_id);
      if (reserve !== undefined) reserves.set(row.event_id, Math.max(0, reserve - row.amount));
    }
  }
  const reserved = [...reserves.values()].reduce((total, amount) => total + amount, 0);
  const available = left - reserved;
  return {
    budget,
    spent,
    left,
    reserved,
    available,
    byKind,
    period: { start: p.start, last: p.last },
    own: person ? ownCycle(s, person) : false,
    pace: prog.state === "current" ? Math.round(budget * prog.ratio) : null,
    daysLeft: prog.daysLeft,
    perDay: prog.state === "current" && prog.daysLeft > 0 && available > 0 ? Math.floor(available / prog.daysLeft) : null,
  };
}

export function livingStatus(data: Data, month: string, today = ymd(new Date())): LivingStatus {
  return budgetStatus(data, month, "joint", today);
}

/** 그 사람의 용돈 */
export function allowanceStatus(data: Data, month: string, person: Person, today = ymd(new Date())): LivingStatus {
  return budgetStatus(data, month, person, today);
}

export interface CategoryUse {
  id: string | null;
  name: string;
  budget: number;
  spent: number;
}

export function categoryUse(data: Data, month: string): CategoryUse[] {
  const rows = spendingsIn(data, month).filter((x) => x.owner === "joint");
  const out: CategoryUse[] = [...data.categories]
    .sort((a, b) => a.sort - b.sort)
    .map((c) => ({ id: c.id, name: c.name, budget: c.budget, spent: sum(rows.filter((r) => r.category_id === c.id), (r) => r.amount) }));
  const none = sum(rows.filter((r) => !r.category_id || !data.categories.some((c) => c.id === r.category_id)), (r) => r.amount);
  if (none > 0) out.push({ id: null, name: "미분류", budget: 0, spent: none });
  return out;
}

/* ---------- 카드값 ---------- */

export interface CardBill {
  card: Account;
  /** 이번 달에 결제되는 금액 (지난 기간 사용분). 결혼 준비로 카드에 낸 돈까지 든, 통장에서 실제로 나가는 합계 */
  dueAmount: number;
  /** dueAmount 중 결혼 준비 */
  dueWedding: number;
  dueDate: string | null;
  /** 이번 기간에 쌓이는 중인 금액 (다음 달 청구). 이용기간을 정한 카드는 다음 결제분 */
  usingAmount: number;
  /** usingAmount 중 결혼 준비 */
  usingWedding: number;
  billing: Account | null;
  /** 이번 결제분의 이용기간 (이용기간 시작일을 정한 카드만) */
  usage: { start: string; last: string } | null;
}

/** 그달에 실제로 나간 금액: 납부 확인 때 다른 금액을 적었으면 그 금액, 아니면 플랜 금액 */
export function actualAmount(i: Pick<MonthItem, "amount" | "paid" | "paid_amount">): number {
  return i.paid && i.paid_amount != null ? i.paid_amount : i.amount;
}

const onCard = (rows: MonthSpending[], cardId: string) => rows.filter((x) => x.pay_kind === "card" && x.account_id === cardId);
const cardRows = (data: Data, cardId: string, key: string, cy: Cycle | null): MonthSpending[] =>
  onCard(spendingsIn(data, key, cy ?? data.settings.cycle_start), cardId);

/**
 * 그 카드로 key 기간에 쓴 금액 + 그 카드로 나간 자동결제 고정비 + 결혼 준비로 낸 금액(wedding).
 * 이용기간(cy)이 있으면 고정비는 카드에 찍힌 날(chargeDate)로 기간을 가르고, 없으면 그 공동 달의 항목이다.
 */
function cardUsage(data: Data, cardId: string, key: string, cy: Cycle | null): { total: number; wedding: number } {
  const cs = data.settings.cycle_start;
  const p = cy ? cy.period(key) : null;
  const spent = sum(cardRows(data, cardId, key, cy), (x) => x.amount);
  const ratios = new Map<string, number>();
  const ratioOf = (month: string) => {
    let r = ratios.get(month);
    if (r === undefined) ratios.set(month, (r = ratioA(data.settings, monthRow(data, month), itemsOf(data, month))));
    return r;
  };
  const fixed = sum(
    data.month_items.filter((i) => !i.skipped && (p ? inPeriod(chargeDate(i, cs), p) : i.month === key)),
    (i) => cardShare(i, cardId, ratioOf),
  );
  const wedding = sum(onCard(spreadIn(weddingCharges(data), key, cy ?? dayCycle(cs)), cardId), (x) => x.amount);
  return { total: spent + fixed + wedding, wedding };
}

/**
 * 이 항목 중 그 카드로 자동결제되는 금액 (실제로 낸 금액 기준). 항목의 곳 하나면 전체,
 * B 몫을 따로 정한 항목(migrations/027)이면 두 사람 몫을 비율로 나눠 그 카드로 정한 쪽만
 */
function cardShare(i: MonthItem, cardId: string, ratioOf: (month: string) => number): number {
  const a = i.method === "card_auto" && i.card_id === cardId;
  const second = sourceFor(i, "b");
  if (second.method === i.method && second.card_id === i.card_id && second.account_id === i.account_id) return a ? actualAmount(i) : 0;
  const b = second.method === "card_auto" && second.card_id === cardId;
  if (!a && !b) return 0;
  const parts = split(actualAmount(i), ratioOf(i.month));
  return (a ? parts.a : 0) + (b ? parts.b : 0);
}

/** 카드 자동결제 항목이 카드에 찍히는 날: 그달의 결제일, 없으면 그달 기간 첫날 */
function chargeDate(i: Pick<MonthItem, "month" | "due_day">, cs: number): string {
  return i.due_day ? dateInMonth(i.month, i.due_day, cs) : periodOf(i.month, cs).start;
}

/**
 * 그 달에 결제되는 카드값. 이용기간 시작일을 정한 카드(migrations/023)는 결제일 전에 끝난 이용기간 사용분
 * (18일 시작·1일 결제면 12/1 에 10/18~11/17), 정하지 않았으면 지난 공동 달 사용분.
 */
export function cardBills(data: Data, month: string): CardBill[] {
  const acc = accountMap(data.accounts);
  const cs = data.settings.cycle_start;
  return data.accounts
    .filter((a) => a.kind === "card" && !a.archived)
    .sort((a, b) => a.sort - b.sort)
    .map((card) => {
      const { dueDate, cy, key } = billCycle(card, month, cs);
      const p = cy?.period(key);
      const due = cardUsage(data, card.id, key, cy);
      const using = cardUsage(data, card.id, addMonths(key, 1), cy);
      return {
        card,
        dueAmount: due.total,
        dueWedding: due.wedding,
        dueDate,
        usingAmount: using.total,
        usingWedding: using.wedding,
        billing: card.billing_account_id ? acc.get(card.billing_account_id) ?? null : null,
        usage: p ? { start: p.start, last: p.last } : null,
      };
    });
}

/** 그 달 결제분이 쓰인 기간 */
function billCycle(card: Account, month: string, cs: number) {
  const dueDate = card.pay_day ? dateInMonth(month, card.pay_day, cs) : null;
  const cy = card.usage_start && dueDate ? dayCycle(card.usage_start) : null;
  // 결제일이 든 이용기간은 아직 안 끝났으니 그 앞 기간이 이번 결제분
  const key = cy && dueDate ? addMonths(cy.monthOf(dueDate), -1) : addMonths(month, -1);
  return { dueDate, cy, key };
}

/** 그 달 카드값(cardBills 의 dueAmount)에 든 지출 기록. 나머지는 결혼 준비(dueWedding)와 그 카드로 자동결제한 고정비다 */
export function cardBillRows(data: Data, month: string, card: Account): MonthSpending[] {
  const { cy, key } = billCycle(card, month, data.settings.cycle_start);
  return cardRows(data, card.id, key, cy);
}

/* ---------- 정산 ---------- */

/** 정산에 드는 기록: 공동 지출을 개인 카드·계좌·현금으로 먼저 낸 것 */
export function advancedRows(data: Data, month: string): MonthSpending[] {
  const acc = accountMap(data.accounts);
  return spendingsIn(data, month).filter((x) => x.owner === "joint" && !(x.account_id && acc.get(x.account_id)?.owner === "joint"));
}

export interface Settlement {
  /** 돈을 보내야 하는 사람 */
  from: Person;
  to: Person;
  amount: number;
  /** 각자 공동비용을 개인 돈으로 먼저 낸 금액 */
  advanced: Record<Person, number>;
}

/** 공동 지출을 개인 카드·계좌·현금으로 먼저 낸 만큼 서로 정산한다. */
export function settlementOf(data: Data, month: string): Settlement | null {
  const m = monthRow(data, month);
  const items = itemsOf(data, month);
  // 공동 생활비를 누가 얼마나 내는가의 비율로 나눈다 (공동 생활비가 없으면 공동비 비율)
  // 생활비에 누가 낼지를 정하지 않았으면 예전과 똑같이 공동비 비율 (이미 체크한 정산 금액이 바뀌지 않게)
  const living = items.filter((i) => i.group === "living" && (i.payer === "joint" || i.pair_id));
  const rA0 = ratioA(data.settings, m, items);
  const livingTotal = sum(living, (i) => i.amount);
  const rA = livingTotal > 0 && living.some((i) => i.funded_by) ? sum(living, (i) => shareOf(i, "a", rA0)) / livingTotal : rA0;
  const advanced: Record<Person, number> = { a: 0, b: 0 };
  for (const x of advancedRows(data, month)) advanced[x.paid_by] += x.amount;
  // A가 먼저 낸 공동비용 중 B 몫, B가 먼저 낸 것 중 A 몫
  const bOwesA = split(advanced.a, rA).b;
  const aOwesB = split(advanced.b, rA).a;
  const net = bOwesA - aOwesB;
  if (net === 0) return advanced.a + advanced.b > 0 ? { from: "a", to: "b", amount: 0, advanced } : null;
  return net > 0 ? { from: "b", to: "a", amount: net, advanced } : { from: "a", to: "b", amount: -net, advanced };
}

/* ---------- 저축 목표 ---------- */

/** 항목이 그달에 실제로 나갔는가: 자동이체·납부는 납부 확인, 직접 이체하는 저축은 이체 완료로 본다. */
export function itemDone(data: Data, item: MonthItem): boolean {
  if (needsPayCheck(item)) return item.paid;
  if (item.group === "saving") {
    const related = transferSteps(data, item.month).filter((t) => t.transfer.parts.some((p) => p.item.id === item.id));
    if (related.length === 0) return item.paid;
    return related.every((t) => findCheck(data.checks, t.id));
  }
  return false;
}

export function goalProgress(data: Data, item: PlanItem, throughMonth?: string): { saved: number; target: number } | null {
  if (!item.goal_amount) return null;
  // 나눠 내는 공동 저축은 두 사람 몫을 합쳐 하나의 목표로 (목표·모은 돈은 두 줄에 같은 값)
  const ids = new Set(item.pair_id ? data.plan_items.filter((p) => p.pair_id === item.pair_id).map((p) => p.id) : [item.id]);
  const paid = sum(
    data.month_items.filter((i) => !i.skipped && i.plan_item_id !== null && ids.has(i.plan_item_id) && (!throughMonth || i.month <= throughMonth) && itemDone(data, i)),
    actualAmount,
  );
  const taken = sum(
    inflowRows(data).filter((f) => f.kind === "withdraw" && f.plan_item_id !== null && ids.has(f.plan_item_id) && (!throughMonth || f.month <= throughMonth) && findCheck(data.checks, checkId("move", f.month, `w:${f.id}`))),
    (f) => f.amount,
  );
  return { saved: (item.goal_start ?? 0) + paid - taken, target: item.goal_amount };
}

/* ---------- 나눠 내는 공동 항목 ---------- */

/** 나눠 낸 공동 항목의 상대 몫 (같은 목록에서 같은 pair_id) */
export function partnerOf<T extends Pick<MonthItem, "id" | "pair_id">>(items: T[], item: T): T | undefined {
  return item.pair_id ? items.find((x) => x.pair_id === item.pair_id && x.id !== item.id) : undefined;
}

/** 화면에 보일 줄: 나눠 낸 두 줄은 a 몫 줄 하나로 묶고 상대 몫은 partner 로 (한쪽만 남았으면 그 줄 하나) */
export function itemRows(items: MonthItem[]): { item: MonthItem; partner?: MonthItem }[] {
  const out: { item: MonthItem; partner?: MonthItem }[] = [];
  const seen = new Set<string>();
  for (const i of items) {
    if (!i.pair_id) {
      out.push({ item: i });
      continue;
    }
    if (seen.has(i.pair_id)) continue;
    seen.add(i.pair_id);
    const partner = partnerOf(items, i);
    const [a, b] = partner && partner.payer === "a" ? [partner, i] : [i, partner];
    out.push({ item: a, partner: b });
  }
  return out;
}

/* ---------- 새 달 ---------- */

/** 플랜 항목이 그 달에 들어가는가: 켜져 있고, 시작·끝 달을 정했으면 그 안 (대출·몇 달만 내는 보험 등) */
export function planInMonth(p: Pick<PlanItem, "active" | "start_month" | "end_month">, month: string): boolean {
  return p.active && (!p.start_month || p.start_month <= month) && (!p.end_month || month <= p.end_month);
}

/** 템플릿에서 그달의 항목을 만든다. id 가 결정적이라 두 폰이 동시에 눌러도 중복되지 않는다. */
export function snapshotItems(month: string, plan: PlanItem[]): MonthItem[] {
  return plan
    .filter((p) => planInMonth(p, month))
    .map((p) => ({
      id: `${month}:${p.id}`,
      month,
      plan_item_id: p.id,
      group: p.group,
      name: p.name,
      amount: p.amount,
      payer: p.payer,
      account_id: p.account_id,
      method: p.method,
      card_id: p.card_id,
      due_day: p.due_day,
      sort: p.sort,
      note: p.note,
      pair_id: p.pair_id ?? null,
      // 025 전 DB 의 플랜 항목에는 칸이 없다 — 없는 칸은 보내지 않는다
      ...(p.funded_by !== undefined ? { funded_by: p.funded_by } : {}),
      ...(p.repay_in !== undefined ? { repay_in: p.repay_in } : {}),
      // 027 전 DB 의 플랜 항목에도 칸이 없다 — B 몫을 따로 정한 항목만 넘긴다
      ...(p.method_b ? { method_b: p.method_b, card_id_b: p.card_id_b ?? null, account_id_b: p.account_id_b ?? null } : {}),
      to_account_id: p.to_account_id ?? null,
      to_name: p.to_name ?? "",
      paid: false,
      paid_at: null,
      paid_by: null,
    }));
}

/**
 * 따로 납부 확인이 필요한 항목. 생활비·용돈은 예산이라 체크하지 않고,
 * 직접 이체하는 저축은 '옮길 돈' 이체 체크가 곧 납입이다.
 */
export function needsPayCheck(i: Pick<MonthItem, "group" | "method">): boolean {
  return i.group === "fixed" || (i.group === "saving" && i.method !== "manual");
}

/**
 * 체크 화면 '저축·투자 납입'에 올라가는 항목. 고정비는 납부 확인 대신 월급날 '옮길 돈'으로 챙기니 여기서 뺀다
 * (달력의 납부 표시는 needsPayCheck 그대로)
 */
export function paysOnCheck(i: Pick<MonthItem, "group" | "method">): boolean {
  return needsPayCheck(i) && i.group !== "fixed";
}

export interface MonthProgress {
  done: number;
  total: number;
}

export function monthProgress(data: Data, month: string, today = ymd(new Date())): MonthProgress {
  const m = monthRow(data, month);
  if (!m) return { done: 0, total: 0 };
  const items = itemsOf(data, month);
  const transfers = [...transferSteps(data, month, today), ...movesOf(data, month)];
  const tDone = transfers.filter((t) => findCheck(data.checks, t.id)).length;
  const pay = items.filter(paysOnCheck);
  const pDone = pay.filter((i) => i.paid).length;
  const bills = cardBills(data, month).filter((b) => b.dueAmount > 0);
  const bDone = bills.filter((b) => findCheck(data.checks, checkId("card", month, b.card.id))).length;
  return { done: tDone + pDone + bDone, total: transfers.length + pay.length + bills.length };
}

/** 그 달 기간의 처음부터 n일째(0부터)까지 쓴 금액 — "지난달 이맘때" 비교용 */
export function spentToDay(data: Data, month: string, owner: Owner, dayIndex: number): number {
  const p = periodOf(month, data.settings.cycle_start);
  const start = parseYmd(p.start);
  const cut = new Date(start.getFullYear(), start.getMonth(), start.getDate() + dayIndex + 1);
  const cutStr = ymd(cut);
  return sum(
    spendingsIn(data, month).filter((x) => x.owner === owner && x.date < cutStr),
    (x) => x.amount,
  );
}

/** 오늘이 이 달 기간의 며칠째인지 (0부터). 지난 달이면 마지막 날. */
export function dayIndexOf(month: string, cycleStart: number, today: string): number {
  const p = periodOf(month, cycleStart);
  const s = parseYmd(p.start).getTime();
  const e = parseYmd(p.last).getTime();
  const t = Math.min(e, Math.max(s, parseYmd(today).getTime()));
  return Math.round((t - s) / 86_400_000);
}

/* ---------- 다른 달에서 불러오기 ---------- */

/** m 보다 앞선 달 중 플랜이 있는 가장 최근 달 */
export function latestMonthBefore(data: Data, m: string): string | null {
  const ids = data.months.map((x) => x.id).filter((id) => id < m).sort();
  return ids.length ? ids[ids.length - 1] : null;
}

/**
 * from 달의 플랜을 to 달 항목으로 그대로 옮긴다 ('다른 달에서 가져오기' — 새 달을 시작할 때는 startItems).
 * - 반복 항목은 그 달의 금액·계좌·방식 그대로 (그 달에만 바꾼 값도 가져온다)
 * - 반복을 끈(삭제한) 항목과 기간이 끝난 항목은 빼고, from 달을 만든 뒤에 새로 만든 반복 항목과 기간이 시작된 항목은 더한다
 *   (from 달에 일부러 넣지 않은 반복 항목은 다시 끌어오지 않는다 — 빈 플랜에서 하나씩 만든 달)
 * - 일회성 항목은 oneOffs 가 켜져 있을 때만
 * id 가 결정적이라 두 폰이 동시에 만들어도 중복되지 않는다.
 */
export function itemsFromMonth(data: Data, from: string, to: string, opts: { oneOffs?: boolean } = {}): MonthItem[] {
  const active = new Set(data.plan_items.filter((p) => planInMonth(p, to)).map((p) => p.id));
  const reset = { paid: false, paid_at: null, paid_by: null, paid_amount: null } as const;
  const out: MonthItem[] = [];
  for (const i of itemsOf(data, from)) {
    if (i.plan_item_id) {
      if (!active.has(i.plan_item_id)) continue;
      out.push({ ...i, ...reset, id: `${to}:${i.plan_item_id}`, month: to });
    } else if (opts.oneOffs && !isStash(i)) {
      const key = i.id.includes(":") ? i.id.slice(i.id.indexOf(":") + 1) : i.id;
      out.push({ ...i, ...reset, id: `${to}:${key}`, month: to });
    }
  }
  const have = new Set(out.map((i) => i.plan_item_id).filter(Boolean));
  const since = monthRow(data, from)?.created_at ?? "";
  const added = data.plan_items.filter((p) => !have.has(p.id) && ((p.created_at ?? "") > since || !planInMonth(p, from)));
  out.push(...snapshotItems(to, added));
  return out;
}

/**
 * from 달 다음으로 to 달을 시작할 때의 항목. from 달에 있던 반복 항목(그 달만 쉰 것 포함)을 원래 플랜 값으로 넣는다 —
 * 'from 달만' 바꾼 금액·낼 사람·쉬기는 따라오지 않는다. 무엇이 달라졌는지는 monthOnlyChanges 로 묻는다.
 * from 달에 일부러 넣지 않은 반복 항목은 다시 끌어오지 않는다(itemsFromMonth 와 같다).
 */
export function startItems(data: Data, from: string, to: string, opts: { oneOffs?: boolean } = {}): MonthItem[] {
  const rows = data.month_items.filter((i) => i.month === from);
  const had = new Set(rows.flatMap((i) => (i.plan_item_id ? [i.plan_item_id] : [])));
  // 그 달만 한 줄로 합친 나눠 내기는 원래 두 줄로 돌아온다
  const pairs = new Set(data.plan_items.filter((p) => p.pair_id && had.has(p.id)).map((p) => p.pair_id));
  const since = monthRow(data, from)?.created_at ?? "";
  const plans = data.plan_items.filter((p) => had.has(p.id) || (p.pair_id && pairs.has(p.pair_id)) || (p.created_at ?? "") > since || !planInMonth(p, from));
  if (!opts.oneOffs) return snapshotItems(to, plans);
  // 그 달만 나눈 반복 항목의 상대 몫은 일회성이 아니다 — 원래 한 줄로 돌아왔으니 넣지 않는다
  const halves = new Set(rows.filter((i) => i.pair_id && i.plan_item_id).map((i) => i.pair_id));
  return [...snapshotItems(to, plans), ...itemsFromMonth(data, from, to, opts).filter((i) => !i.plan_item_id && !(i.pair_id && halves.has(i.pair_id)))];
}

/** 값이 달라졌는지 비교할 칸 */
export const PLAN_FIELDS = ["name", "amount", "payer", "funded_by", "repay_in", "method", "account_id", "card_id", "method_b", "account_id_b", "card_id_b", "due_day", "to_account_id", "to_name"] as const;

/** 그 달의 줄이 원래 플랜과 같은가 */
export function sameAsPlan(i: MonthItem, p: PlanItem): boolean {
  return !i.skipped && Boolean(i.pair_id) === Boolean(p.pair_id) && PLAN_FIELDS.every((k) => (i[k] ?? "") === (p[k] ?? ""));
}

/** from 달에만 바꾼 반복 항목 하나 — to 달에는 원래 플랜대로 들어가 있다 */
export interface MonthOnlyChange {
  planId: string;
  name: string;
  /** from 달의 줄들 (나눠 냈으면 두 줄) */
  was: MonthItem[];
  /** 원래 플랜 (나눠 내면 두 줄) */
  plan: PlanItem[];
  /** to 달에 지금 있는 줄들 */
  now: MonthItem[];
}

/** to 달을 시작하면서 원래대로 돌아간 것들. to 달에서 그 항목을 이미 고쳤거나 뺐으면 묻지 않는다 */
export function monthOnlyChanges(data: Data, from: string, to: string): MonthOnlyChange[] {
  const rowsOf = (month: string, ids: Set<string>) => {
    const own = data.month_items.filter((i) => i.month === month && i.plan_item_id && ids.has(i.plan_item_id));
    const pair = new Set(own.flatMap((i) => (i.pair_id ? [i.pair_id] : [])));
    return [...own, ...data.month_items.filter((i) => i.month === month && !i.plan_item_id && i.pair_id && pair.has(i.pair_id))];
  };
  const matches = (rows: MonthItem[], plan: PlanItem[]) => rows.length === plan.length && plan.every((p) => rows.some((i) => i.plan_item_id === p.id && sameAsPlan(i, p)));
  const seen = new Set<string>();
  return data.plan_items.flatMap((p) => {
    if (!planInMonth(p, from) || !planInMonth(p, to) || seen.has(p.id)) return [];
    const plan = p.pair_id ? data.plan_items.filter((x) => x.pair_id === p.pair_id && x.active) : [p];
    plan.forEach((x) => seen.add(x.id));
    const ids = new Set(plan.map((x) => x.id));
    const was = rowsOf(from, ids);
    const now = rowsOf(to, ids);
    if (was.length === 0 || matches(was, plan) || !matches(now, plan)) return [];
    return [{ planId: p.id, name: p.name, was, plan, now }];
  });
}

/** 'from 달처럼'을 골랐을 때 to 달에 쓸 줄과 지울 줄 */
export function likeBefore(change: MonthOnlyChange, to: string): { rows: MonthItem[]; drop: string[] } {
  const rows = change.was.map((i) => {
    const id = i.id.includes(":") ? `${to}:${i.id.slice(i.id.indexOf(":") + 1)}` : `${to}:${i.id}`;
    const now = change.now.find((x) => x.id === id);
    // 서버가 채우는 칸은 옮기지 않는다. rev 는 지금 줄의 것
    const row = { ...i };
    for (const k of ["rev", "created_at", "created_by", "updated_at", "updated_by"] as const) delete row[k];
    return { ...row, id, month: to, paid: false, paid_at: null, paid_by: null, paid_amount: null, ...(now?.rev !== undefined ? { rev: now.rev } : {}) };
  });
  const keep = new Set(rows.map((i) => i.id));
  return { rows, drop: change.now.filter((i) => !keep.has(i.id)).map((i) => i.id) };
}

/** 이미 있는 달에 from 달 항목 중 빠진 것만 (반복 항목은 같은 항목, 일회성은 같은 이름·종류면 있는 것으로 본다) */
export function missingFromMonth(data: Data, from: string, to: string, opts: { oneOffs?: boolean } = {}): MonthItem[] {
  const cur = itemsOf(data, to);
  const plans = new Set(cur.map((i) => i.plan_item_id).filter(Boolean));
  const names = new Set(cur.map((i) => `${i.group}|${i.name.trim()}`));
  return itemsFromMonth(data, from, to, opts).filter((i) =>
    i.plan_item_id ? !plans.has(i.plan_item_id) : !names.has(`${i.group}|${i.name.trim()}`),
  );
}
