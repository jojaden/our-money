// 할 일 만들기 — 이체·납부·카드값·정산·일정 할 일을 자료에서 뽑는다. 화면은 components/tasks.tsx 의 useTasks 로 쓴다.

import type { Check, Data, MonthItem, Person } from "./types";
import { METHOD_LABEL } from "./types";
import {
  accountMap,
  actualAmount,
  addMonths,
  cardBills,
  checkId,
  dateInMonth,
  findCheck,
  fundOf,
  itemsOf,
  monthRow,
  movesOf,
  nameOf,
  other,
  paydayDate,
  paysOnCheck,
  settlementOf,
  transferSteps,
  type CardBill,
  type Settlement,
  type Transfer,
} from "./calc";
import { iga, monthLabel, num, parseYmd, shortDate, ymd } from "./format";
import { driftAmount, isFronted } from "./plan";
import { eventTodos, timeText, type EventTodo } from "./calendar";
import { payeeOf } from "./payee";

type ToggleCheck = (c: Omit<Check, "done_at" | "done_by">, on: boolean) => Promise<boolean>;

export type TaskKind = "transfer" | "pay" | "card" | "settle" | "event";

export interface Task {
  key: string;
  kind: TaskKind;
  title: string;
  /** 출발 → 도착 (이체만) */
  from?: string;
  to?: string;
  /** 이체: 출발·도착 계좌 id (지갑에서 그 계좌의 이체를 찾을 때) */
  route?: { from: string | null; to: string | null };
  sub: string;
  amount: number;
  /** 기한 (YYYY-MM-DD) */
  due: string | null;
  /** 이체: 옮길 사람의 이번 달 월급날 (YYYY-MM-DD) */
  payday?: string;
  /** 이체: 결제일이 월급날보다 빨라서 지난 월급에서 미리 옮겨야 함 */
  early?: boolean;
  /** 이체: 월급날보다 빠르지만 상대가 먼저 보내 준 돈으로 옮긴다 */
  fronted?: boolean;
  /** 이체: 모아 둔 돈에서 꺼내기 */
  pull?: boolean;
  /** 납부: 받는 곳 (copy 는 복사할 계좌번호) */
  payee?: { text: string; copy: string | null } | null;
  /** 보조 줄과 따로 끝까지 보여 줄 경고 (보조 줄은 한 줄에서 잘릴 수 있다) */
  warn?: string;
  /** 이체: 체크한 뒤 금액이 바뀌었을 때 차액 안내 (끝낸 줄에도 보인다) */
  drift?: string;
  /** 끝낸 뒤 달라진 금액 — 양수면 더 보낼 돈, 음수면 덜 보내도 되는 돈 */
  gap?: number;
  /** 바뀐 금액만큼 더 보냈거나(덜 보냈거나) 확인했을 때 체크 금액을 지금 금액으로 맞춘다 */
  settleDrift?: () => Promise<boolean>;
  done: boolean;
  doneBy: Person | null;
  person: Person | "joint";
  transfer?: Transfer;
  item?: MonthItem;
  bill?: CardBill;
  settlement?: Settlement;
  /** 일정 할 일 (그 회차) */
  todo?: EventTodo;
  toggle: () => Promise<boolean>;
}

/** 체크 화면이 이체 줄에 건네는 '어디서 나가는지 정하기' — 시트는 체크 화면이 열어 줄이 바뀌어도 닫히는 동안 남는다 */
export interface RouteFix {
  /** person: 그 이체를 하는 사람 (B 몫의 나가는 곳을 따로 정한 공동 항목은 B 몫의 곳을 고친다) */
  open: (items: MonthItem[], person: Person) => void;
  /** 월급통장을 정하는 시트 (남의 항목을 대신 낼 때 도착인 주인의 월급통장이 없을 때) */
  salary: (person: Person) => void;
  /** 정하면 이미 체크한 다른 줄(상대 월급날 포함)의 이체가 바뀌는지 */
  locked: (items: MonthItem[]) => boolean;
}

export function dueState(due: string | null, today: string, done: boolean): "done" | "overdue" | "soon" | "later" | "none" {
  if (done) return "done";
  if (!due) return "none";
  if (due < today) return "overdue";
  const diff = (parseYmd(due).getTime() - parseYmd(today).getTime()) / 86_400_000;
  return diff <= 3 ? "soon" : "later";
}

/** 월급날이 아직 안 와서 지금 할 수 없는 이체 (미리 옮겨야 하는 것은 제외) */
export function waiting(t: Task, today: string): boolean {
  return t.kind === "transfer" && !t.done && !t.early && Boolean(t.payday) && t.payday! > today;
}

/**
 * 자동으로 나가는 납부(자동이체·카드 자동결제)인데 날짜가 지나도 체크 전 — 늦은 게 아니니 "지남"으로 다그치지 않고 "잘 나갔나요?"로 묻는다.
 * (안드로이드 결제 알림으로 확인되면 자동으로 체크한다 — 그 전까지는 사람이 확인)
 */
export function asking(t: Task, today: string): boolean {
  return t.kind === "pay" && !t.done && t.due !== null && t.due < today && (t.item?.method === "account_auto" || t.item?.method === "card_auto");
}

/** 이 사람이 월급날에 할 일 */
export interface PaydayGroup {
  person: Person;
  /** 이번 달 월급날 */
  date: string;
  /** 지난달 월급날 — 결제일이 이번 월급날보다 빠른 이체는 이 월급에서 미리 옮긴다 */
  prevDate: string;
  transfers: Task[];
}

/** [auto]: 자동으로 나가는 납부 — "까지"가 아니라 나가는 날짜만 ("5/25"). 그날 나가는 것이지 그날까지 해야 하는 일이 아니다 */
export function dueText(due: string | null, today: string, auto = false): string {
  if (!due) return "";
  if (due === today) return "오늘";
  const diff = Math.round((parseYmd(due).getTime() - parseYmd(today).getTime()) / 86_400_000);
  if (diff === 1) return "내일";
  if (diff < 0) return `${shortDate(due)} 지남`;
  return auto ? shortDate(due) : `${shortDate(due)}까지`;
}

/** 자동이체·카드 자동결제 납부 */
export function isAutoPay(t: Task): boolean {
  return t.kind === "pay" && (t.item?.method === "account_auto" || t.item?.method === "card_auto");
}

function names(parts: { item: MonthItem }[]) {
  const n = [...new Set(parts.map((p) => p.item.name))];
  return n.length > 3 ? `${n.slice(0, 3).join("·")} 외 ${n.length - 3}건` : n.join("·");
}

function driftOf(c: Check | undefined, amount: number): string | undefined {
  const d = driftAmount(c, amount);
  if (d === 0) return undefined;
  return `체크한 뒤 금액이 바뀌었어요: ${d > 0 ? `${num(d)}원 더 옮겨야 해요` : `${num(-d)}원 덜 옮겨도 돼요`}`;
}

export function buildTasks(
  data: Data,
  month: string,
  today: string,
  toggleCheck: ToggleCheck,
  togglePaid: (i: MonthItem) => Promise<boolean>,
) {
  const s = data.settings;
  const m = monthRow(data, month);
  if (!m) return { tasks: [], transfers: [], pays: [], fixed: [], bills: [], settle: null, paydays: [], started: false };
  const items = itemsOf(data, month);
  const acc = accountMap(data.accounts);
  const accName = (id: string | null) => (id ? acc.get(id)?.name ?? "삭제된 계좌" : "계좌 미지정");
  const transfers: Task[] = transferSteps(data, month, today).map(({ id, kind, transfer: t, early }) => {
    const c = findCheck(data.checks, id);
    // 각자 자기 월급날에 옮긴다. 결제일이 월급날보다 늦으면 그 결제일이 기한,
    // 월급날보다 빠르면 이번 월급으로는 늦으니 지난 월급에서 미리 옮겨 둬야 한다
    const payday = paydayDate(month, s, t.person);
    const fronted = isFronted({ early, transfer: t });
    const pay = t.dueDay ? dateInMonth(month, t.dueDay, s.cycle_start) : null;
    return {
      key: id,
      kind: "transfer",
      title: `${accName(t.from)} → ${accName(t.to)}`,
      from: accName(t.from),
      to: accName(t.to),
      route: { from: t.from, to: t.to },
      sub: names(t.parts),
      warn: fronted ? `${iga(nameOf(s, other(t.person)))} 먼저 보내 준 돈이에요` : early ? `결제일 ${shortDate(pay!)}이 월급날보다 빨라요` : undefined,
      // 남는 돈 비율이면 상대 개인 항목만 바뀌어도 금액이 바뀐다 — 체크할 때 옮긴 금액과 다르면 차액을 말한다
      drift: driftOf(c, t.amount),
      gap: driftAmount(c, t.amount),
      settleDrift: c && c.amount !== t.amount ? () => toggleCheck({ ...c, amount: t.amount }, true) : undefined,
      amount: t.amount,
      due: pay ?? payday,
      payday,
      early,
      fronted,
      done: Boolean(c),
      doneBy: c?.done_by ?? null,
      person: t.person,
      transfer: t,
      toggle: () => toggleCheck({ id, month, kind, amount: t.amount }, !c),
    };
  });

  // 대신 내준 돈 갚기, 저축에서 꺼내기 — 이체와 같은 줄로 그 사람 월급날에
  for (const v of movesOf(data, month)) {
    const c = findCheck(data.checks, v.id);
    const payday = paydayDate(month, s, v.person);
    // 월급날이 지난 뒤에 꺼내기로 했으면 정한 날이 기한이다 (적자마자 '지남'이 되지 않게)
    const decided = v.inflow?.created_at ? ymd(new Date(v.inflow.created_at)) : "";
    transfers.push({
      key: v.id,
      kind: "transfer",
      title: `${accName(v.from)} → ${accName(v.to)}`,
      from: accName(v.from),
      to: accName(v.to),
      route: { from: v.from, to: v.to },
      sub: v.repay ? `${v.repay.item.month === month ? "" : `${monthLabel(v.repay.item.month)} `}${v.name} — ${iga(nameOf(s, v.repay.to))} 대신 낸 돈` : `${v.name || "모아 둔 돈"}에서 꺼내기`,
      drift: driftOf(c, v.amount),
      gap: driftAmount(c, v.amount),
      settleDrift: c && c.amount !== v.amount ? () => toggleCheck({ ...c, amount: v.amount }, true) : undefined,
      pull: !v.repay,
      amount: v.amount,
      due: decided > payday ? decided : payday,
      payday,
      done: Boolean(c),
      doneBy: c?.done_by ?? null,
      person: v.person,
      toggle: () => toggleCheck({ id: v.id, month, kind: "move", amount: v.amount }, !c),
    });
  }

  // 체크했는데 지금은 없는 이체 (남는 돈이 0 이 되었거나 항목을 지워 그 줄이 사라진 경우) — 체크만 남아 묻히지 않게
  // 끝낸 줄로 보이고, 이미 옮긴 금액을 알려 준다. 체크를 풀면 기록도 지워져 줄이 사라진다
  const live = new Set(transfers.map((t) => t.key));
  for (const c of data.checks) {
    if ((c.kind !== "transfer" && c.kind !== "move") || c.month !== month || live.has(c.id)) continue;
    const kind = c.kind;
    // id: t:{달}:{출발}>{도착}[:{사람}] — 사람은 같은 월급통장을 쓸 때만 붙는다. 미리 옮기기는 m:{달}:e: 뒤가 같은 모양
    const key = c.id.slice(checkId(kind, month).length).replace(/^e:/, "");
    if (!key.includes(">")) {
      // 갚기·꺼내기 — 그 항목이 없어졌거나 대신 내기를 취소했다
      transfers.push({
        key: c.id,
        kind: "transfer",
        title: key.startsWith("w:") ? "꺼내기로 한 돈" : "대신 낸 돈 갚기",
        sub: "이번 달엔 옮길 돈이 없어요",
        gap: -c.amount,
        drift: `체크한 뒤 옮길 돈이 없어졌어요: 이미 옮긴 ${num(c.amount)}원은 되돌려도 돼요`,
        amount: 0,
        due: null,
        payday: paydayDate(month, s, c.done_by),
        done: true,
        doneBy: c.done_by,
        person: c.done_by,
        toggle: () => toggleCheck({ id: c.id, month, kind, amount: c.amount }, false),
      });
      continue;
    }
    const [route, tail] = key.split(":");
    const [from, to] = route.split(">");
    const person: Person = tail === "a" || tail === "b" ? tail : from === s.salary_account_a ? "a" : from === s.salary_account_b ? "b" : c.done_by;
    transfers.push({
      key: c.id,
      kind: "transfer",
      title: `${accName(from)} → ${accName(to)}`,
      from: accName(from),
      to: accName(to),
      route: { from, to },
      sub: "이번 달엔 옮길 돈이 없어요",
      gap: -c.amount,
      drift: `체크한 뒤 옮길 돈이 없어졌어요: ${num(c.amount)}원 덜 옮겨도 돼요`,
      amount: 0,
      due: null,
      payday: paydayDate(month, s, person),
      done: true,
      doneBy: c.done_by,
      person,
      toggle: () => toggleCheck({ id: c.id, month, kind, amount: c.amount }, false),
    });
  }

  const payTask = (i: MonthItem): Task => {
    const via = i.method === "card_auto" ? accName(i.card_id) : accName(i.account_id);
    const paid = actualAmount(i);
    // 누가 낼지 정한 항목은 그 사람의 체크 (남의 고정비도 내가 내기로 했으면 내 몫이다). 나눠 내는 줄은 줄마다 그 사람
    const payer = fundOf(i);
    const who = i.pair_id ? `공동 · ${nameOf(s, i.payer)} 몫` : payer !== i.payer ? `${nameOf(s, i.payer)} 것 · ${iga(nameOf(s, payer))} 내요` : nameOf(s, i.payer);
    return {
      key: i.id,
      kind: "pay",
      title: i.name,
      // 실제로 낸 금액이 플랜과 다르면 플랜 금액을 앞에 남긴다
      // 나눠 내는 공동 항목은 각자 자기 몫을 체크한다
      sub: `${paid !== i.amount ? `플랜 ${num(i.amount)}원 · ` : ""}${who} · ${METHOD_LABEL[i.method]} · ${via}`,
      payee: i.method === "card_auto" ? null : payeeOf(i, data.accounts),
      amount: paid,
      due: i.due_day ? dateInMonth(month, i.due_day, s.cycle_start) : null,
      done: i.paid,
      doneBy: i.paid_by,
      person: payer,
      item: i,
      toggle: () => togglePaid(i),
    };
  };
  const pays = items.filter(paysOnCheck).map(payTask);
  // 저절로 나가는 고정비 — 체크 화면의 할 일은 아니라 tasks 에 넣지 않고, 폰 알림과 결제 알림 맞추기만 쓴다 (직접 보내는 것은 이체로 챙긴다)
  const fixed = items.filter((i) => i.group === "fixed" && (i.method === "account_auto" || i.method === "card_auto")).map(payTask);

  const bills: Task[] = cardBills(data, month)
    .filter((b) => b.dueAmount > 0)
    .map((b) => {
      const id = checkId("card", month, b.card.id);
      const c = findCheck(data.checks, id);
      return {
        key: id,
        kind: "card",
        title: `${b.card.name} 결제 준비`,
        sub: `${b.usage ? `${shortDate(b.usage.start)}~${shortDate(b.usage.last)} 사용분 · ` : ""}${b.billing ? `${b.billing.name}에 있어야 해요` : "결제 계좌 미지정"}`,
        amount: b.dueAmount,
        due: b.dueDate,
        done: Boolean(c),
        doneBy: c?.done_by ?? null,
        person: b.card.owner,
        bill: b,
        toggle: () => toggleCheck({ id, month, kind: "card", amount: b.dueAmount }, !c),
      };
    });

  const st = settlementOf(data, month);
  let settle: Task | null = null;
  const settleId = checkId("settle", month);
  const settled = findCheck(data.checks, settleId);
  if (st && st.amount > 0) {
    const id = settleId;
    const c = settled;
    settle = {
      key: id,
      kind: "settle",
      title: `${nameOf(s, st.from)} → ${nameOf(s, st.to)} 정산`,
      sub: "공동 지출을 개인 돈으로 먼저 낸 만큼",
      amount: st.amount,
      due: null,
      done: Boolean(c),
      doneBy: c?.done_by ?? null,
      person: st.from,
      settlement: st,
      // 비율이나 지출이 바뀌어 정산 금액이 달라졌으면 차액을 말한다
      drift: c && c.amount !== st.amount ? `체크한 뒤 금액이 바뀌었어요: ${c.amount < st.amount ? `${num(st.amount - c.amount)}원 더 보내야 해요` : `${num(c.amount - st.amount)}원 덜 보내도 돼요`}` : undefined,
      gap: driftAmount(c, st.amount),
      settleDrift: c && c.amount !== st.amount ? () => toggleCheck({ ...c, amount: st.amount }, true) : undefined,
      toggle: () => toggleCheck({ id, month, kind: "settle", amount: st.amount }, !c),
    };
  } else if (settled) {
    // 정산을 체크했는데 지금은 정산할 돈이 없다 — 체크만 남아 묻히지 않게 끝낸 줄로 남긴다
    settle = {
      key: settleId,
      kind: "settle",
      title: "두 사람 정산",
      sub: "이번 달엔 정산할 돈이 없어요",
      gap: -settled.amount,
      drift: `체크한 뒤 정산할 돈이 없어졌어요: 보낸 ${num(settled.amount)}원은 돌려받아도 돼요`,
      amount: 0,
      due: null,
      done: true,
      doneBy: settled.done_by,
      person: settled.done_by,
      toggle: () => toggleCheck({ id: settleId, month, kind: "settle", amount: settled.amount }, false),
    };
  }

  const paydays: PaydayGroup[] = (["a", "b"] as Person[])
    .map((p) => ({
      person: p,
      date: paydayDate(month, s, p),
      prevDate: paydayDate(addMonths(month, -1), s, p),
      transfers: transfers.filter((t) => t.person === p),
    }))
    .sort((x, y) => x.date.localeCompare(y.date) || x.person.localeCompare(y.person));

  const tasks = [...transfers, ...pays, ...bills, ...(settle ? [settle] : [])];
  return { tasks, transfers, pays, fixed, bills, settle, paydays, started: true };
}

/** [from, to] 의 일정 할 일 — 기간 일정은 끝 날이 기한 */
export function eventTasks(data: Data, from: string, to: string, toggleCheck: ToggleCheck): Task[] {
  const s = data.settings;
  return eventTodos(data, from, to).map((t) => {
    const { event: e, start, end } = t.occ;
    return {
      key: t.id,
      kind: "event",
      title: e.title,
      sub: [start === end ? shortDate(start) : `${shortDate(start)}~${shortDate(end)}`, timeText(e), e.owner !== "joint" ? nameOf(s, e.owner) : "", e.note].filter(Boolean).join(" · "),
      amount: e.amount ?? 0,
      due: end,
      done: Boolean(t.check),
      doneBy: t.check?.done_by ?? null,
      person: e.owner,
      todo: t,
      toggle: () => toggleCheck({ id: t.id, month: t.month, kind: "event", amount: e.amount ?? 0 }, !t.check),
    };
  });
}

/** 할 일을 급한 순서로 */
export function byUrgency(a: Task, b: Task): number {
  if (a.done !== b.done) return a.done ? 1 : -1;
  const ad = a.due ?? "9999";
  const bd = b.due ?? "9999";
  if (ad !== bd) return ad.localeCompare(bd);
  const order = { transfer: 0, pay: 1, card: 2, settle: 3, event: 4 };
  return order[a.kind] - order[b.kind];
}
