// 결혼 준비 (migrations/031) — 남은 돈·합계 계산과 저장 묶음. 카드값에 드는 부분은 calc.ts 에 있다.

import { householdSpendings, settlementOf, type Settlement } from "./calc";
import { num, parseYmd, ymd } from "./format";
import { deleteOp, upsertOp, type Op } from "./ops";
import type { Data, Owner, Settings, Spending, WeddingItem, WeddingPayment } from "./types";

/** 예상 금액은 범위일 수 있다. 정해진 금액은 min = max */
export interface Range {
  min: number;
  max: number;
}

/** 항목·결제·모아 둔 돈의 위 끝 (031 의 CHECK) */
export const MAX_WEDDING = 1_000_000_000;
export const MIN_DAY = "2000-01-01";
export const MAX_DAY = "2100-12-31";
/** 031 의 CHECK 가 받는 날인가 — 해를 덜 치면 0026년 같은 값이 온다 */
export const dayOk = (day: string) => day >= MIN_DAY && day <= MAX_DAY;

export const EMPTY: Range = { min: 0, max: 0 };
const one = (n: number): Range => ({ min: n, max: n });
const add = (a: Range, b: Range): Range => ({ min: a.min + b.min, max: a.max + b.max });
const minus = (a: Range, n: number): Range => ({ min: Math.max(0, a.min - n), max: Math.max(0, a.max - n) });
export const sumRange = (xs: Range[]): Range => xs.reduce(add, EMPTY);

/** 이 DB 에서 결혼 준비를 쓸 수 있는가. 칸은 세 표를 모두 읽은 전체 불러오기에서만 생긴다(store 의 keepGate) */
export const weddingReady = (s: Settings): boolean => s.wedding_on !== undefined;
/** 화면에 보일까 — 설정에서 켰을 때만 */
export const weddingShown = (s: Settings): boolean => s.wedding_on === true;

export interface WeddingLine {
  item: WeddingItem;
  payment: WeddingPayment;
  /** 아직 저장되지 않은 나머지 줄. 처음 낼 때 만든다 */
  virtual: boolean;
  /** 낼 금액. 낸 줄은 실제로 낸 금액 */
  amount: Range;
  paid: boolean;
  /** 낼 날. 식 당일에 낼 돈은 날을 비워도 결혼식 날 */
  due: string | null;
  /** 계약금·잔금. 한 번에 내는 항목이면 빈 글 */
  label: string;
}

export interface WeddingItemView {
  item: WeddingItem;
  lines: WeddingLine[];
  paid: number;
  left: Range;
  /** 화면에 보이는 항목 금액 = 낸 돈 + 남은 돈. 예상과 다르게 냈으면 실제로 낸 금액을 따른다 */
  total: Range;
}

export const restId = (itemId: string) => `r:${itemId}`;

export function blankPayment(itemId: string, id = restId(itemId)): WeddingPayment {
  return { id, item_id: itemId, name: "", amount: null, due_on: null, pay_kind: null, account_id: null, installment_months: 1, paid_on: null, paid_amount: null, paid_by: null, spending_id: null, sort: 0 };
}

const byDue = (a: WeddingLine, b: WeddingLine) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.item.sort - b.item.sort || Number(a.payment.amount === null) - Number(b.payment.amount === null) || a.payment.sort - b.payment.sort;

/** 항목 하나의 결제 줄과 남은 돈 */
export function itemView(item: WeddingItem, rows: WeddingPayment[], weddingDate: string | null | undefined): WeddingItemView {
  const mine = rows.filter((p) => p.item_id === item.id);
  const payments = mine.some((p) => p.amount === null) ? mine : [...mine, blankPayment(item.id)];
  const paid = payments.reduce((n, p) => n + (p.paid_amount ?? 0), 0);
  const fixed = payments.reduce((n, p) => n + (p.paid_on ? 0 : (p.amount ?? 0)), 0);
  const rest = minus({ min: item.amount_min, max: item.amount_max }, paid + fixed);
  const lines = payments
    .map((p): WeddingLine => {
      const isRest = p.amount === null;
      return {
        item,
        payment: p,
        virtual: !mine.includes(p),
        amount: p.paid_on ? one(p.paid_amount ?? 0) : isRest ? rest : one(p.amount ?? 0),
        paid: p.paid_on !== null,
        due: p.due_on ?? (item.timing === "day" ? (weddingDate ?? null) : null),
        label: p.name || (payments.length < 2 ? "" : isRest ? "잔금" : "나눠 내기"),
      };
    })
    .filter((l) => l.paid || l.amount.max > 0)
    .sort((a, b) => Number(b.paid) - Number(a.paid) || (a.paid ? a.payment.paid_on!.localeCompare(b.payment.paid_on!) : byDue(a, b)));
  const left = sumRange(lines.filter((l) => !l.paid).map((l) => l.amount));
  return { item, lines, paid, left, total: add(one(paid), left) };
}

export function weddingItems(data: Data): WeddingItemView[] {
  return [...(data.wedding_items ?? [])].sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id)).map((i) => itemView(i, data.wedding_payments ?? [], data.settings.wedding_date));
}

export interface WeddingGroup {
  name: string;
  items: WeddingItemView[];
  total: Range;
  paid: number;
  left: Range;
}

export function weddingGroups(data: Data): WeddingGroup[] {
  const out = new Map<string, WeddingItemView[]>();
  for (const v of weddingItems(data)) out.set(v.item.group_name, [...(out.get(v.item.group_name) ?? []), v]);
  return [...out].map(([name, items]) => ({ name, items, total: sumRange(items.map((v) => v.total)), paid: items.reduce((n, v) => n + v.paid, 0), left: sumRange(items.map((v) => v.left)) }));
}

export interface WeddingTotals {
  /** 식 전까지 우리 돈으로 준비할 돈 (이미 낸 돈은 빼고) */
  prepare: Range;
  /** prepare 중 금액이 정해진 것과 예상인 것 */
  confirmed: number;
  estimated: Range;
  paid: number;
  left: Range;
  /** left 중 축의금으로 / 우리 돈으로 낼 것 */
  gift: Range;
  ours: Range;
  /** prepare 에서 모아 둔 돈을 뺀 것 */
  toSave: Range;
}

export function weddingTotals(data: Data): WeddingTotals {
  const views = weddingItems(data);
  const left = (f: (i: WeddingItem) => boolean) => sumRange(views.filter((v) => f(v.item)).map((v) => v.left));
  const before = (i: WeddingItem) => i.timing === "before" && i.source === "ours";
  const prepare = left(before);
  return {
    prepare,
    confirmed: left((i) => before(i) && i.confirmed).max,
    estimated: left((i) => before(i) && !i.confirmed),
    paid: views.reduce((n, v) => n + v.paid, 0),
    left: left(() => true),
    gift: left((i) => i.source === "gift"),
    ours: left((i) => i.source === "ours"),
    toSave: minus(prepare, data.settings.wedding_saved ?? 0),
  };
}

/** 낼 것으로 세는 줄 — 예비비는 쓸 일이 생겨야 내는 돈이라 뺀다 */
const payable = (data: Data) => weddingItems(data).filter((v) => !v.item.reserve).flatMap((v) => v.lines);

function plusDays(day: string, n: number): string {
  const d = parseYmd(day);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

/** 이 안에 낼 것이면 노란 버튼으로 권한다 */
const NEAR_DAYS = 7;

export interface WeddingChecks {
  /** 맨 위에 합계를 보이는 달력 달: 이번 달에 낼 것이 없으면 다음으로 낼 것이 있는 달 */
  month: string;
  current: boolean;
  /** 예비비를 뺀 결제 줄 전체 — 날짜를 안 정한 것도 센다 */
  count: number;
  done: number;
  /** month 에 낼 돈 */
  left: Range;
  next: WeddingLine | null;
  /** 다음에 낼 것이 아직 먼 날인가 */
  far: boolean;
  rest: WeddingLine[];
  undated: WeddingLine[];
}

export function weddingChecks(data: Data, today: string): WeddingChecks {
  const lines = payable(data);
  const unpaid = lines.filter((l) => !l.paid && l.due).sort(byDue);
  const now = today.slice(0, 7);
  const inMonth = (m: string) =>
    lines.filter((l) => {
      if (!l.due) return false;
      const due = l.due.slice(0, 7);
      // 지난달까지 못 낸 것은 이번 달에 낼 것이고, 이번 달에 냈으면 이번 달에 낸 것으로 남는다
      return due === m || (m === now && due < m && (!l.paid || l.payment.paid_on!.slice(0, 7) === m));
    });
  const current = inMonth(now).length > 0 || unpaid.length === 0;
  const month = current ? now : unpaid[0].due!.slice(0, 7);
  const mine = inMonth(month);
  const left = sumRange(mine.filter((l) => !l.paid).map((l) => l.amount));
  const next = unpaid[0] ?? null;
  return {
    month,
    current,
    count: lines.length,
    done: lines.filter((l) => l.paid).length,
    left,
    next,
    far: next !== null && next.due! > plusDays(today, NEAR_DAYS),
    rest: unpaid.slice(1),
    undated: lines.filter((l) => !l.paid && !l.due),
  };
}

/** 달력과 폰 알림에 보일 낼 날. 어떤 가계 계산에도 들지 않는다 */
export function weddingDues(data: Data): WeddingLine[] {
  return weddingShown(data.settings) ? payable(data).filter((l) => !l.paid && l.due).sort(byDue) : [];
}

/** 달력과 폰 알림에 놓을 날짜 하나 — 안 낸 결제와 안 끝낸 할 일. 살림 계산에는 들어가지 않는다 */
export interface WeddingDate {
  key: string;
  date: string;
  title: string;
  owner: Owner;
  /** 할 일이면 null */
  amount: Range | null;
}

export function weddingDates(data: Data): WeddingDate[] {
  if (!weddingShown(data.settings)) return [];
  return [
    ...weddingDues(data).map((l) => ({ key: l.payment.id, date: l.due!, title: lineName(l), owner: "joint" as const, amount: l.amount })),
    ...data.wedding_todos.filter((t) => t.due_on && !t.done_on).map((t) => ({ key: t.id, date: t.due_on!, title: t.title, owner: t.owner, amount: null })),
  ].sort((a, b) => a.date.localeCompare(b.date));
}

/** 카드값 합계 아래에 나눠 적는 글 — 결혼 준비 결제가 없으면 null 이라 지금까지의 화면 그대로다 */
export function billSplit(total: number, wedding: number): string | null {
  if (wedding <= 0) return null;
  return [total > wedding && `생활\u00a0${num(total - wedding)}원`, `결혼\u00a0준비\u00a0${num(wedding)}원`].filter(Boolean).join(" · ");
}

export const lineName = (l: WeddingLine) => (l.label ? `${l.item.name} ${l.label}` : l.item.name);

/* ---------- 저장 묶음 ---------- */

export type PaidFields = Pick<WeddingPayment, "pay_kind" | "account_id" | "installment_months" | "spending_id"> & { paid_on: string; paid_amount: number; paid_by: NonNullable<WeddingPayment["paid_by"]> };

const UNPAID = { paid_on: null, paid_amount: null, paid_by: null, spending_id: null } as const;

/** ops 와, 그 뒤 최신 자료로 만드는 되돌리기 */
export interface Change {
  ops: Op[];
  undo: (latest: Data) => Op[];
}

/** 이미 있던 줄인데 rev 를 모르면 이 폰이 막 넣고 답을 못 받은 줄이다. 서버의 첫 rev 는 1 이고, 비워 보내면 서버가 견주지 않아 상대가 고친 것을 덮는다 */
export const known = <T extends { rev?: number }>(row: T): T => (row.rev == null ? { ...row, rev: 1 } : row);

const seedRest = (itemId: string, sort = 0): Op => upsertOp("wedding_payments", [{ ...blankPayment(itemId), sort }], { ignoreDuplicates: true });

const paymentOf = (data: Data, id: string) => (data.wedding_payments ?? []).find((p) => p.id === id);

/** 저장 전 값으로 되돌린다. rev 는 지금 것을 쓴다 */
const restore = (latest: Data, before: WeddingPayment): Op[] => {
  const now = paymentOf(latest, before.id);
  if (!now) return [];
  const { paid_on, paid_amount, paid_by, spending_id, pay_kind, account_id, installment_months } = before;
  return [upsertOp("wedding_payments", [known({ ...now, paid_on, paid_amount, paid_by, spending_id, pay_kind, account_id, installment_months })])];
};

/**
 * 냈어요. keepRest 는 나머지 줄을 덜 냈을 때 남은 돈을 다음에 내는 것 — 낸 만큼 새 줄을 넣고 나머지 줄은 그대로 둔다
 */
export function payOps(line: WeddingLine, money: PaidFields, part?: { keepRest: true; id: string; name: string }): Change {
  const p = line.payment;
  const base = line.virtual ? [seedRest(p.item_id)] : [];
  if (part) {
    const row: WeddingPayment = { ...blankPayment(p.item_id, part.id), name: part.name, sort: p.sort, amount: money.paid_amount, ...money };
    return {
      ops: [...base, upsertOp("wedding_payments", [row])],
      undo: (latest) => {
        const now = paymentOf(latest, part.id);
        // 낸 줄은 서버가 지우지 못하게 하므로 먼저 안 낸 것으로
        return now ? [upsertOp("wedding_payments", [known({ ...now, ...UNPAID })]), deleteOp("wedding_payments", [part.id])] : [];
      },
    };
  }
  // 새로 만든 기본 줄의 rev 는 1 이다. 다른 폰이 먼저 냈으면 2 라 이 저장은 충돌로 거절된다
  return { ops: [...base, upsertOp("wedding_payments", [known({ ...p, ...money })])], undo: (latest) => restore(latest, p) };
}

/** 낸 것을 취소한다. 이은 기록은 가계부로 돌아간다 */
export function unpayOps(p: WeddingPayment): Change {
  return { ops: [upsertOp("wedding_payments", [known({ ...p, ...UNPAID, installment_months: 1 })])], undo: (latest) => restore(latest, p) };
}

/** 가계부 카드 기록의 값을 결제 줄로 옮긴다 */
export function fromSpending(s: Spending): PaidFields {
  return { paid_on: s.date, paid_amount: s.amount, paid_by: s.paid_by, pay_kind: "card", account_id: s.account_id, installment_months: s.installment_months ?? 1, spending_id: s.id };
}

/** 이미 낸 결제에 가계부 기록을 잇거나(늦게 온 카드 알림), 이은 기록의 바뀐 값을 따른다 */
export function linkOps(p: WeddingPayment, s: Spending): Change {
  return { ops: [upsertOp("wedding_payments", [known({ ...p, ...fromSpending(s), paid_by: p.paid_by ?? s.paid_by })])], undo: (latest) => restore(latest, p) };
}

/**
 * 항목 저장. before 는 창을 연 때의 결제 줄, payments 는 화면에 남은 줄 — 그사이 상대가 넣은 줄은 before 에 없어 지우지 않는다.
 * 그대로인 줄은 보내지 않는다. 나머지 줄은 창에 없었어도 그사이 상대가 만들어 냈을 수 있어, 없을 때만 넣고 고친 값은 rev 를 견주게 따로 보낸다.
 * 그 저장이 되면 서버의 rev 는 늘 2 다. 답을 잃으면 다시 보내도 rev 를 돌려받지 못하므로 같은 값을 rev 2 로 한 번 더 실어 이 폰에 남긴다 (서버는 같은 내용이라 건너뛴다)
 */
export function saveItemOps(before: WeddingPayment[], item: WeddingItem, payments: WeddingPayment[]): Op[] {
  const kept = new Set(payments.map((p) => p.id));
  const gone = before.filter((p) => !kept.has(p.id));
  const old = new Set(before.map((p) => p.id));
  const rest = payments.find((p) => p.id === restId(item.id));
  const seed = rest?.rev == null ? [seedRest(item.id, rest?.sort ?? 99)] : [];
  const same = (x: WeddingPayment, y: WeddingPayment) => JSON.stringify(x) === JSON.stringify(y);
  const changed = payments
    .filter((p) => !before.some((x) => x.id === p.id && same(x, p)) && !(p === rest && same(p, { ...blankPayment(item.id), sort: p.sort })))
    .map((p) => (p === rest || old.has(p.id) ? known(p) : p));
  // 낸 줄은 서버가 지우지 못하게 하므로 먼저 안 낸 것으로
  const cleared = gone.filter((p) => p.paid_on).map((p) => known({ ...p, ...UNPAID }));
  // 푼 줄이 먼저 가야 그 기록을 다른 줄에 이을 수 있다 (한 기록에 한 줄만 받는 유니크)
  const [linked, free] = [changed.filter((p) => p.spending_id), changed.filter((p) => !p.spending_id)];
  const settled = seed.length ? changed.filter((p) => p.id === restId(item.id)).map((p) => ({ ...p, rev: 2 })) : [];
  return [upsertOp("wedding_items", [before.length ? known(item) : item]), ...seed, upsertOp("wedding_payments", [...free, ...cleared]), upsertOp("wedding_payments", linked), upsertOp("wedding_payments", settled), deleteOp("wedding_payments", gone.map((p) => p.id))].filter((o) => (o.op === "upsert" ? o.rows.length : o.ids.length) > 0);
}

/** 낸 돈이 있으면 null — 먼저 낸 것을 취소해야 한다 */
export function removeItemOps(data: Data, itemId: string): Op[] | null {
  const mine = (data.wedding_payments ?? []).filter((p) => p.item_id === itemId);
  if (mine.some((p) => p.paid_on)) return null;
  return [...(mine.length ? [deleteOp("wedding_payments", mine.map((p) => p.id))] : []), deleteOp("wedding_items", [itemId])];
}

/* ---------- 가계부 기록과 맞추기 ---------- */

const RECORD_DAYS = 60;
/** 냈어요를 누른 날과 카드 기록의 날이 이만큼까지 달라도 같은 결제일 수 있다 */
const TWIN_DAYS = 7;

const movable = (s: Spending) => s.pay_kind === "card" && !s.review?.includes("canceled");

/**
 * 이 금액으로 적힌 카드 기록 (최근 것부터). 여럿이면 화면이 고르게 한다.
 * draft 는 아직 저장하지 않은 결제 줄 — 거기서 이은 기록은 빼고, 이음을 푼 기록은 다시 내놓는다
 */
export function recordsFor(data: Data, amount: number, today: string, draft?: { itemId: string; rows: WeddingPayment[]; moved: ReadonlyMap<string, Spending> }): Spending[] {
  const from = plusDays(today, -RECORD_DAYS);
  const held = new Set(draft?.rows.map((r) => r.spending_id));
  const freed = draft ? data.wedding_payments.filter((p) => p.spending_id && p.item_id === draft.itemId && !held.has(p.spending_id)).flatMap((p) => draft.moved.get(p.spending_id!) ?? []) : [];
  return [...householdSpendings(data).filter((s) => s.date >= from), ...freed]
    .filter((s) => movable(s) && s.amount === amount && !held.has(s.id))
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

/** 카드로 냈다고 적었는데 아직 기록과 잇지 않은 결제 중 이 지출과 같은 것 */
function twins(data: Data, s: Spending): WeddingLine[] {
  if (!movable(s)) return [];
  const [from, to] = [plusDays(s.date, -TWIN_DAYS), plusDays(s.date, TWIN_DAYS)];
  return weddingItems(data)
    .flatMap((v) => v.lines)
    .filter(({ payment: p }) => p.pay_kind === "card" && !p.spending_id && p.account_id === s.account_id && p.paid_amount === s.amount && p.paid_on !== null && p.paid_on >= from && p.paid_on <= to);
}

export const paidTwin = (data: Data, s: Spending): WeddingLine | null => twins(data, s)[0] ?? null;

/** 이 카드 지출로 냈을 법한 결혼 결제. 범위로 적은 예상은 생활비와 우연히 겹치기 쉬워 뺀다. 숨겼을 때는 이미 낸 것만 — 잇지 않으면 카드값에 두 번 든다 */
export function linesFor(data: Data, s: Spending): WeddingLine[] {
  if (!movable(s)) return [];
  const paid = twins(data, s);
  return !weddingShown(data.settings) ? paid : [...paid, ...payable(data).filter((l) => !l.paid && l.amount.min === s.amount && l.amount.max === s.amount)];
}

/** 창을 연 뒤(known 은 그때 낸 줄) 같은 항목에 같은 금액으로 적힌 낸 돈 — 두 사람이 한 결제를 각자 적었을 수 있다 */
export function samePaid(data: Data, itemId: string, amount: number, known: ReadonlySet<string>): WeddingPayment | null {
  return data.wedding_payments.find((p) => p.item_id === itemId && p.paid_amount === amount && !known.has(p.id)) ?? null;
}

export interface SettledShift {
  month: string;
  before: Settlement | null;
  after: Settlement | null;
}

/** 이 지출을 결혼 준비로 옮기면 정산할 돈이 바뀌는, 이미 정산을 끝낸 달 */
export function settledShifts(data: Data, s: Spending): SettledShift[] {
  const moved = { ...data, spendings: data.spendings.filter((x) => x.id !== s.id) };
  const signed = (x: Settlement | null) => (x ? (x.from === "a" ? x.amount : -x.amount) : 0);
  return data.checks
    .filter((c) => c.kind === "settle")
    .map(({ month }) => ({ month, before: settlementOf(data, month), after: settlementOf(moved, month) }))
    .filter((x) => signed(x.before) !== signed(x.after))
    .sort((a, b) => a.month.localeCompare(b.month));
}

/** 이은 기록이 취소됐거나 달라졌는가. 기록을 모르면(불러온 기간 밖) 말하지 않는다 */
export function issueOf(p: WeddingPayment, s: Spending | undefined): "canceled" | "changed" | null {
  if (!p.spending_id || !s) return null;
  if (s.review?.includes("canceled")) return "canceled";
  return s.amount !== p.paid_amount || s.date !== p.paid_on || s.account_id !== p.account_id || (s.installment_months ?? 1) !== p.installment_months ? "changed" : null;
}
