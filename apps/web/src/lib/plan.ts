import type { Account, Check, Data, HistoryRow, Month, MonthInflow, MonthItem, Person, PlanItem, Settings } from "./types";
import { METHOD_LABEL } from "./types";
import {
  addMonths,
  goalProgress,
  salaryAccount,
  stashId,
  burdenOf,
  cardBills,
  dateInMonth,
  flowsOf,
  itemsOf,
  lanes,
  monthRow,
  movesOf,
  other,
  paydayDate,
  ratioA,
  PLAN_FIELDS,
  snapshotItems,
  currentMonth,
  sameAsPlan,
  sourceFor,
  split,
  transferSteps,
  type TransferStep,
} from "./calc";
import { payeeOf } from "./payee";

// 플랜 화면이 저장 전에 보여 주는 것 — 적는 중인 줄을 넣은 자료(draftOf)를 체크·이체와 같은 계산에 그대로 넣는다.
// 화면용 계산을 따로 만들면 저장한 뒤 체크의 할 일과 어긋난다.

export interface Draft {
  settings?: Settings;
  months?: Month[];
  items?: MonthItem[];
  /** 지울 달 항목 id */
  drop?: string[];
  inflows?: MonthInflow[];
}

function merge<T extends { id: string }>(list: T[], rows: T[] = [], drop: string[] = []): T[] {
  if (!rows.length && !drop.length) return list;
  const next = new Map(rows.map((r) => [r.id, r]));
  const out = list.filter((x) => !drop.includes(x.id)).map((x) => next.get(x.id) ?? x);
  const had = new Set(list.map((x) => x.id));
  return [...out, ...rows.filter((r) => !had.has(r.id))];
}

export function draftOf(data: Data, d: Draft): Data {
  return {
    ...data,
    settings: d.settings ?? data.settings,
    months: merge(data.months, d.months),
    month_items: merge(data.month_items, d.items, d.drop),
    month_inflows: merge(data.month_inflows ?? [], d.inflows),
  };
}

/** 두 사람의 남는 돈 (모자라면 음수) */
export function leftOf(data: Data, month: string): Record<Person, number> {
  const [a, b] = lanes(data.settings, monthRow(data, month), itemsOf(data, month), flowsOf(data, month));
  return { a: a.left, b: b.left };
}

/** '이렇게 옮겨요' 한 줄 */
export interface FlowRow {
  /** 언제 (YYYY-MM-DD, 정하지 않았으면 null) */
  date: string | null;
  /** 그날까지 (그 전에만 옮기면 된다) */
  until?: boolean;
  from: string;
  /** 도착하는 내 계좌. 없으면 how 만 보인다 */
  to: string | null;
  /** 밖으로 나가는 돈의 받는 곳이나 이름 */
  how?: string;
  amount: number;
}

const NO_ACCOUNT = "계좌 미지정";

/** 월급날보다 먼저 나가지만 상대가 먼저 보내 준 돈으로 옮기는 이체 — 지난 월급이 아니라 나가는 날까지만 옮기면 된다 */
export function isFronted({ early, transfer: t }: Pick<TransferStep, "early" | "transfer">): boolean {
  return early && t.parts.every((p) => p.item.funded_by && p.item.funded_by !== t.person);
}

/** 고른 항목들의 돈이 언제 어디에서 어디로 가는지 — 월급날 이체, 갚기(다음 달 것까지), 항목이 실제로 나가는 날 */
export function flowRows(data: Data, month: string, ids: Set<string>, today: string): FlowRow[] {
  const s = data.settings;
  const nameOfAcc = (id: string | null) => (id ? data.accounts.find((a) => a.id === id)?.name ?? "삭제된 계좌" : NO_ACCOUNT);
  const rows: FlowRow[] = [];

  for (const { transfer: t, early } of transferSteps(data, month, today)) {
    const parts = t.parts.filter((p) => ids.has(p.item.id));
    const amount = parts.reduce((a, p) => a + p.amount, 0);
    if (amount <= 0) continue;
    const covered = isFronted({ early, transfer: { ...t, parts } });
    const date = !early ? paydayDate(month, s, t.person) : covered && t.dueDay ? dateInMonth(month, t.dueDay, s.cycle_start) : paydayDate(addMonths(month, -1), s, t.person);
    rows.push({ date, until: covered || undefined, from: nameOfAcc(t.from), to: nameOfAcc(t.to), amount });
  }

  for (const i of itemsOf(data, month)) {
    if (!ids.has(i.id) || i.group !== "fixed" || i.amount <= 0) continue;
    const e = split(i.amount, ratioA(s, monthRow(data, month), itemsOf(data, month)));
    const second = sourceFor(i, "b");
    const parted = i.method_b && (second.method !== i.method || second.account_id !== i.account_id || second.card_id !== i.card_id);
    const outs = parted ? [{ ...sourceFor(i, "a"), amount: e.a }, { ...second, amount: e.b }] : [{ method: i.method, card_id: i.card_id, account_id: i.account_id, amount: i.amount }];
    const date = i.due_day ? dateInMonth(month, i.due_day, s.cycle_start) : null;
    for (const o of outs) {
      if (o.method !== "card_auto") {
        if (o.method !== "cash" && !o.account_id) continue;
        const same = rows.find((r) => r.how && r.date === date && r.from === nameOfAcc(o.account_id) && r.how === outLabel(i, data));
        if (same) same.amount += o.amount;
        else rows.push({ date, from: o.method === "cash" ? "현금" : nameOfAcc(o.account_id), to: i.to_account_id ? nameOfAcc(i.to_account_id) : null, how: outLabel(i, data), amount: o.amount });
        continue;
      }
      if (!o.card_id) continue;
      rows.push({ date, from: nameOfAcc(o.card_id), to: null, how: `${i.name} 카드 결제`, amount: o.amount });
      const bill = billFor(data, month, o.card_id, date);
      if (bill) rows.push({ date: bill.date, from: bill.from ?? "결제 계좌 미지정", to: null, how: "카드값으로 빠져요", amount: o.amount });
    }
  }

  for (const m of [month, addMonths(month, 1)])
    for (const v of movesOf(data, m)) if (v.repay && ids.has(v.repay.item.id)) rows.push({ date: paydayDate(m, s, v.person), from: nameOfAcc(v.from), to: nameOfAcc(v.to), amount: v.amount });

  return rows.map((r, n) => ({ r, n })).sort((x, y) => (x.r.date ?? "9999").localeCompare(y.r.date ?? "9999") || x.n - y.n).map((x) => x.r);
}

function outLabel(i: MonthItem, data: Data): string {
  return payeeOf(i, data.accounts)?.text ?? `${i.name} ${METHOD_LABEL[i.method]}`;
}

/** 그 카드로 date 에 쓴 돈이 빠져나가는 날과 통장 */
function billFor(data: Data, month: string, cardId: string, date: string | null): { date: string; from: string | null } | null {
  for (let n = 0; n <= 3; n++) {
    const b = cardBills(data, addMonths(month, n)).find((x) => x.card.id === cardId);
    if (!b?.dueDate) return null;
    if (b.usage ? date !== null && date >= b.usage.start && date <= b.usage.last : n === 1) return { date: b.dueDate, from: b.billing?.name ?? null };
  }
  return null;
}

/** 누가 낼지와 돌려받기를 함께 정한다 — 갚기는 상대의 개인 항목을 대신 낼 때만 남는다(DB CHECK). 칸이 없는 옛 줄에는 값이 있을 때만 보낸다 */
export function fundFields(prev: Pick<MonthItem, "funded_by" | "repay_in"> | undefined, payer: MonthItem["payer"], fund: Person | null, repay: 0 | 1 | null = null): Pick<MonthItem, "funded_by" | "repay_in"> {
  const r = fund !== null && payer !== "joint" && fund !== payer ? repay : null;
  return {
    ...(fund !== null || prev?.funded_by !== undefined ? { funded_by: fund } : {}),
    ...(r !== null || prev?.repay_in !== undefined ? { repay_in: r } : {}),
  };
}

/** 이 달에만 플랜과 다른 항목인가 (고치는 화면의 '적용'이 '1월만'으로 시작한다) */
export function onlyThisMonth(data: Data, rows: MonthItem[]): boolean {
  return rows.some((i) => {
    const p: PlanItem | undefined = i.plan_item_id ? data.plan_items.find((x) => x.id === i.plan_item_id) : undefined;
    return !p || !p.active || !sameAsPlan(i, p);
  });
}

/** '매달'로 바꾼 것이 같이 닿아야 하는, 이미 만들어 둔 달 — 월급날이 되면 다음 달이 미리 만들어진다. 지난 달은 건드리지 않는다 */
export function laterMonths(data: Data, month: string, today: string): Month[] {
  const now = currentMonth(data.settings.cycle_start, today);
  return data.months.filter((m) => m.id > month && m.id >= now && !m.closed_at);
}

/**
 * 그 달들에 바뀔 줄. 새 항목은 넣고, 고친 항목은 원래 플랜 그대로이던 줄만 바꾼다(그 달만 다르게 정한 값은 지킨다).
 * 나눠 내기를 켜고 끈 것은 줄 수가 달라져 다음에 만드는 달부터 바뀐다
 */
export function laterRows(data: Data, month: string, plans: PlanItem[], today: string): MonthItem[] {
  const months = laterMonths(data, month, today).map((m) => m.id);
  return plans.flatMap((next) => {
    const was = data.plan_items.find((p) => p.id === next.id);
    if (!was) return next.pair_id && data.plan_items.some((p) => p.pair_id === next.pair_id) ? [] : months.flatMap((m) => snapshotItems(m, [next]));
    if ((was.pair_id ?? null) !== (next.pair_id ?? null)) return [];
    return plainRows(data, months, was)
      .map((i) => ({ ...i, ...Object.fromEntries(PLAN_FIELDS.filter((k) => next[k] !== undefined).map((k) => [k, next[k]])) }))
      .filter((i) => !sameAsPlan(i, was));
  });
}

/** 매달 빼면 그 달들에서도 뺄 줄 */
export function laterDrops(data: Data, month: string, plans: PlanItem[], today: string): MonthItem[] {
  const months = laterMonths(data, month, today).map((m) => m.id);
  return plans.flatMap((p) => plainRows(data, months, p));
}

function plainRows(data: Data, months: string[], plan: PlanItem): MonthItem[] {
  return data.month_items.filter((i) => months.includes(i.month) && i.plan_item_id === plan.id && !i.paid && sameAsPlan(i, plan));
}

/* ---------- 이미 보낸 뒤 바꾸기 ---------- */

/** 체크한 뒤 금액이 바뀐 만큼 — 양수면 더 보낼 돈, 음수면 덜 보내도 되는 돈. 체크 화면과 등록 화면이 같이 쓴다 */
export function driftAmount(c: Pick<Check, "amount"> | undefined, amount: number): number {
  return c ? amount - c.amount : 0;
}

export interface SentDrift {
  person: Person;
  doneAt: string;
  to: string | null;
  sent: number;
  now: number;
}

/** 이 변경 때문에 금액이 달라지는, 이미 보낸 이체들. 전부터 어긋나 있던 것은 다시 말하지 않는다 */
export function driftsOf(before: Data, after: Data, month: string, today: string): SentDrift[] {
  const stepsOf = (d: Data) => [
    ...transferSteps(d, month, today).map((x) => ({ id: x.id, person: x.transfer.person, to: x.transfer.to, amount: x.transfer.amount })),
    ...movesOf(d, month).map((v) => ({ id: v.id, person: v.person, to: v.to, amount: v.amount })),
  ];
  const next = new Map(stepsOf(after).map((x) => [x.id, x]));
  return stepsOf(before).flatMap((was) => {
    const c = before.checks.find((x) => x.id === was.id);
    const now = next.get(was.id)?.amount ?? 0;
    return c && now !== was.amount && driftAmount(c, now) !== 0 ? [{ person: was.person, doneAt: c.done_at, to: was.to, sent: c.amount, now }] : [];
  });
}

/* ---------- 채우기 ---------- */

/** 월급이 모자란 사람의 부족한 돈을 채우는 방법. 모두 이번 달만 */
export interface Fill {
  /** 상대가 대신 낼 개인 항목 id */
  cover: string[];
  /** 이번 달 쉴 저축 id */
  rest: string[];
  /** 용돈 항목 id → 이번 달 용돈 */
  allowance: Record<string, number>;
  /** 저축·비상금에서 꺼낼 돈 */
  withdraw: MonthInflow | null;
}

export interface FillChoices {
  cover: MonthItem[];
  rest: MonthItem[];
  allowance: MonthItem[];
}

export function fillChoices(data: Data, month: string, person: Person): FillChoices {
  const mine = itemsOf(data, month).filter((i) => i.payer === person && !i.pair_id && i.amount > 0);
  const own = mine.filter((i) => !i.funded_by || i.funded_by === person);
  return { cover: own.filter((i) => i.group === "fixed" || i.group === "living"), rest: own.filter((i) => i.group === "saving"), allowance: own.filter((i) => i.group === "allowance") };
}

export function fillRows(data: Data, month: string, person: Person, fill: Fill): MonthItem[] {
  const c = fillChoices(data, month, person);
  const partner = other(person);
  return [
    // 한 사람이 내기로 하면 B 몫의 나가는 곳은 쓰지 않는다 — 개인 항목이라 이미 비어 있다
    ...c.cover.filter((i) => fill.cover.includes(i.id)).map((i) => ({ ...i, funded_by: partner })),
    ...c.rest.filter((i) => fill.rest.includes(i.id)).map((i) => ({ ...i, skipped: true })),
    ...c.allowance.filter((i) => fill.allowance[i.id] !== undefined && fill.allowance[i.id] !== i.amount).map((i) => ({ ...i, amount: fill.allowance[i.id] })),
  ];
}

/** 처음 열었을 때 골라 둘 것: 상대가 하나만 내도 채워지면 그중 가장 작은 항목. 없으면 비워 둔다 */
export function suggestedCover(data: Data, month: string, person: Person): string[] {
  const left = leftOf(data, month);
  const short = -left[person];
  if (short <= 0) return [];
  const fits = fillChoices(data, month, person)
    .cover.filter((i) => i.amount >= short && i.amount <= left[other(person)])
    .sort((x, y) => x.amount - y.amount);
  return fits.length ? [fits[0].id] : [];
}

/* ---------- 이번 달만 옮겨 두기 ---------- */

/** 더 들어온 돈이나 남는 돈을 옮겨 둘 수 있는 통장 — 저축이 가는 통장부터 */
export function stashAccounts(data: Data, person: Person): Account[] {
  const saved = new Set(data.plan_items.filter((p) => p.active && p.group === "saving" && p.payer !== other(person)).map((p) => p.account_id));
  const pay = [salaryAccount(data.settings, "a"), salaryAccount(data.settings, "b")];
  return data.accounts
    .filter((a) => a.kind === "bank" && !a.archived && a.owner !== other(person) && !pay.includes(a.id))
    .sort((x, y) => Number(saved.has(y.id)) - Number(saved.has(x.id)) || x.sort - y.sort);
}

/** 이번 달만 있는 저축 한 줄 — 월급날 옮길 돈이 되어 체크에 들어간다 */
export function stashRow(data: Data, month: string, person: Person, to: Account, amount: number, key: string): MonthItem {
  return {
    id: stashId(month, key),
    month,
    plan_item_id: null,
    group: "saving",
    name: to.name.slice(0, 40),
    amount,
    payer: person,
    account_id: to.id,
    card_id: null,
    method: "manual",
    due_day: null,
    sort: Math.max(0, ...data.month_items.filter((i) => i.month === month).map((i) => i.sort)) + 1,
    note: "",
    paid: false,
    paid_at: null,
    paid_by: null,
  };
}

export interface Pocket {
  account: Account;
  /** 이 통장에 모으는 목표 저축. 꺼내면 모은 돈이 줄어든다 */
  goal: PlanItem | null;
  /** 앱이 아는 모은 돈 — 목표를 정한 저축만. 통장 잔액은 모른다 */
  saved: number | null;
}

/** 돈을 꺼내 올 수 있는 통장. 모은 돈을 아는 저축부터 */
export function pocketsOf(data: Data, person: Person): Pocket[] {
  return stashAccounts(data, person)
    .flatMap((account): Pocket[] => {
      const goals = data.plan_items.filter((p, n, list) => p.active && p.group === "saving" && p.goal_amount && p.account_id === account.id && p.payer !== other(person) && (!p.pair_id || list.findIndex((x) => x.pair_id === p.pair_id) === n));
      return goals.length ? goals.map((goal) => ({ account, goal, saved: goalProgress(data, goal)!.saved })) : [{ account, goal: null, saved: null }];
    })
    .sort((x, y) => (y.saved ?? -1) - (x.saved ?? -1));
}

/* ---------- 정할 것 ---------- */

/** 월급날보다 먼저 나가서 미리 준비해야 하는 항목 (이 사람 몫). 상대가 먼저 내기로 했거나 이미 옮긴 것은 뺀다 */
export interface EarlyDue {
  person: Person;
  item: MonthItem;
  amount: number;
  /** 나가는 날 */
  due: string;
  payday: string;
  /** 미리 옮길 수 있는 앞 월급날 */
  before: string;
  /** 상대가 이 항목을 먼저 낼 수 있는 날 (개인 항목이고 상대 월급날이 나가는 날보다 빠를 때만) */
  partnerPayday: string | null;
}

export function earlyDues(data: Data, month: string, today: string): EarlyDue[] {
  const s = data.settings;
  const done = new Set(data.checks.map((c) => c.id));
  return transferSteps(data, month, today)
    .filter((t) => t.early && !done.has(t.id))
    .flatMap(({ transfer: t }) =>
      t.parts.flatMap((p): EarlyDue[] => {
        const i = p.item;
        if (!i.due_day || (i.funded_by && i.funded_by !== t.person)) return [];
        const due = dateInMonth(month, i.due_day, s.cycle_start);
        const payday = paydayDate(month, s, t.person);
        if (due >= payday) return [];
        const theirs = paydayDate(month, s, other(t.person));
        return [{ person: t.person, item: i, amount: p.amount, due, payday, before: paydayDate(addMonths(month, -1), s, t.person), partnerPayday: i.payer === t.person && !i.pair_id && theirs <= due ? theirs : null }];
      }),
    )
    .sort((x, y) => x.due.localeCompare(y.due));
}

/** 나가는 통장을 정하지 않은 항목 */
export function missingSource(data: Data, month: string): MonthItem[] {
  return itemsOf(data, month).filter((i) => i.amount > 0 && i.method !== "cash" && (i.method === "card_auto" ? !i.card_id : !i.account_id));
}

/* ---------- 상대가 바꾼 것 ---------- */

export interface PartnerChange {
  /** 마지막 기록 번호 */
  id: number;
  op: HistoryRow["op"];
  name: string;
  item: MonthItem | undefined;
  /** 내 몫이 달라졌으면 전후 금액 */
  mine: [number, number] | null;
}

/** 돈이 오가는 데 상관있는 칸. 완료 표시나 메모만 바뀐 것은 알리지 않는다 */
const MATTERS = ["name", "amount", "payer", "funded_by", "repay_in", "pair_id", "due_day", "method", "account_id", "card_id", "method_b", "account_id_b", "card_id_b", "to_account_id", "to_name", "skipped"];

/** 상대가 seen 뒤로 이 달 플랜에서 바꾼 항목들 — 최근 것부터, 항목마다 하나 */
export function partnerChanges(data: Data, rows: HistoryRow[], month: string, me: Person, seen: number): PartnerChange[] {
  // 새 달을 만들며 한꺼번에 들어간 줄은 바꾼 것이 아니다 (같은 트랜잭션이라 시각이 같다)
  const started = new Set(rows.filter((h) => h.table_name === "months" && h.op === "insert").map((h) => h.at));
  const mineOf = rows.filter(
    (h) =>
      h.id > seen && h.person === other(me) && h.table_name === "month_items" && h.row_id?.startsWith(`${month}:`) && !started.has(h.at) && (h.op !== "update" || Object.keys(h.after ?? {}).some((k) => MATTERS.includes(k))),
  );
  const byRow = new Map<string, HistoryRow[]>();
  for (const h of [...mineOf].sort((x, y) => y.id - x.id)) byRow.set(h.row_id!, [...(byRow.get(h.row_id!) ?? []), h]);
  const rA = ratioA(data.settings, monthRow(data, month), itemsOf(data, month));
  const share = (i: MonthItem) => (i.skipped ? 0 : burdenOf(i, me, rA));
  return [...byRow.values()].flatMap((list): PartnerChange[] => {
    const item = data.month_items.find((i) => i.id === list[0].row_id);
    const last = list[0];
    const name = item?.name ?? ((last.before?.name ?? last.after?.name) as string | undefined);
    if (!name) return [];
    // 넣었다가 지운 것은 남은 변화가 없다
    if (!item && list.some((h) => h.op === "insert")) return [];
    const op = list.some((h) => h.op === "insert") ? "insert" : last.op;
    // 바뀐 칸만 남으므로 지금 줄에서 거꾸로 되돌려 처음 값을 만든다
    const was = item && op === "update" ? list.reduce((i, h) => ({ ...i, ...(h.op === "update" ? h.before : {}) }), item) : null;
    const mine: [number, number] | null = item && was && share(was) !== share(item) ? [share(was), share(item)] : null;
    return [{ id: last.id, op, name, item, mine }];
  });
}
