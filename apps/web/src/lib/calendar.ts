// 달력: 일정 반복 펼치기, D-day, 날짜별 표시(월급날·카드 결제일·이체일·일정)와 그날 쓴 돈.
// 달력은 가계부 기간(예: 10/25~11/24)이 아니라 보통 달력 달(11/1~11/30)로 그린다.

import type { CalEvent, Check, Data, MonthItem, Owner, Person, Spending } from "./types";
import { weddingDates, type WeddingDate } from "./wedding";
import { actualAmount, cardBills, checkId, dateInMonth, findCheck, itemsOf, monthOf, monthRow, nameOf, needsPayCheck, paydayDate, paydayNominal } from "./calc";
import { dateWithDay, numKo, parseYmd, ymd } from "./format";

/** 일정 한 번 (기간이면 start~end, 끝 날 포함) */
export interface Occurrence {
  event: CalEvent;
  start: string;
  end: string;
}

const DAY = 86_400_000;

function days(a: string, b: string): number {
  return Math.round((parseYmd(b).getTime() - parseYmd(a).getTime()) / DAY);
}

export function addDays(date: string, n: number): string {
  const d = parseYmd(date);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

/** 그 해·달의 day 일 (그 달에 없는 날이면 말일 — 2/29 → 2/28, 31일 → 30일) */
function dayIn(y: number, m: number, day: number): string {
  const last = new Date(y, m + 1, 0).getDate();
  return ymd(new Date(y, m, Math.min(day, last)));
}

/** [from, to] (둘 다 포함) 와 겹치는 일정들. 반복은 시작일 이후만 */
export function occurrences(e: CalEvent, from: string, to: string): Occurrence[] {
  const len = e.end_date ? Math.max(0, days(e.start_date, e.end_date)) : 0;
  const first = parseYmd(e.start_date);
  const starts: string[] = [];
  if (e.repeat === "none") starts.push(e.start_date);
  else {
    // 기간이 길면 앞 달·앞 해에 시작한 것이 걸칠 수 있다
    const f = parseYmd(addDays(from, -len));
    const t = parseYmd(to);
    if (e.repeat === "monthly") {
      for (let y = f.getFullYear(), m = f.getMonth(); y < t.getFullYear() || (y === t.getFullYear() && m <= t.getMonth()); m === 11 ? (y++, (m = 0)) : m++) {
        starts.push(dayIn(y, m, first.getDate()));
      }
    } else {
      for (let y = f.getFullYear(); y <= t.getFullYear(); y++) starts.push(dayIn(y, first.getMonth(), first.getDate()));
    }
  }
  return starts
    .filter((s) => s >= e.start_date)
    .map((s) => ({ event: e, start: s, end: addDays(s, len) }))
    .filter((o) => o.end >= from && o.start <= to);
}

/** 오늘 이후(진행 중 포함) 가장 가까운 한 번 — 3년 안에서 찾는다 */
/**
 * 상대가 within(ms) 안에 새로 더한 공동 일정·할 일·D-day 인가 — 종 알림 모음(7일)과 켜져 있을 때 토스트(2분)가 같이 쓴다.
 * 만든 사람·때는 DB 트리거가 채운다(created_by·created_at). 내가 만든 것, 개인 일정, 만든 사람을 모르는 옛 일정은 아니다.
 */
export function isPartnerJointAdd(e: CalEvent, me: Person, now: number, within: number): boolean {
  if (e.owner !== "joint" || !e.created_by || e.created_by === me || !e.created_at) return false;
  const at = Date.parse(e.created_at);
  return Number.isFinite(at) && now - at <= within;
}

export function nextOccurrence(e: CalEvent, today: string): Occurrence | null {
  return occurrences(e, today, addDays(today, 3 * 366))[0] ?? null;
}

/** D-day 글: "D-12", "오늘", "진행 중 · 3일 남음" */
export function ddayText(o: Occurrence, today: string): string {
  if (o.start > today) return `D-${days(today, o.start)}`;
  if (o.start === o.end || o.end === today) return o.end === today && o.start !== o.end ? "오늘 마감" : "오늘";
  return `진행 중 · ${days(today, o.end)}일 남음`;
}

export type MarkKind = "payday" | "card" | "item" | "event" | "wedding";

/** 달력 칸에 찍는 것 하나 */
export interface Mark {
  kind: MarkKind;
  date: string;
  title: string;
  amount?: number | null;
  owner?: Owner;
  /** 이체일이면 그 항목 (그날 목록에서 바로 완료) */
  item?: MonthItem;
  /** 월급날이면 그 월급으로 나누는 가계부 달 */
  month?: string;
  /** 카드 결제일이면 그 체크 (checks id·가계부 달) */
  bill?: { id: string; month: string };
  /** 일정이면 그 일정 (눌러서 고치기) */
  event?: CalEvent;
  /** 기간 일정의 시작·끝 (칸마다 띠를 그린다) */
  occ?: Occurrence;
  /** 결혼 준비에서 낼 돈이나 할 일이면 그 날짜 (끝내는 것은 체크의 결혼 준비에서) */
  wedding?: WeddingDate;
  /** 월급날이 주말이라 앞 평일로 당겨졌으면 원래 날짜 */
  nominal?: string;
}

/** 그 날짜에 끝낼 체크인가 — 카드값·이체·납부, 그리고 할 일 일정(기간이면 끝나는 날). 달력 칸의 고리 띠와 위젯이 같은 기준을 쓴다 */
export function isCheckOn(m: Mark, date: string): boolean {
  if (m.kind === "card" || m.kind === "item" || m.kind === "wedding") return true;
  return Boolean(m.event?.todo) && (!m.occ || m.occ.start === m.occ.end || m.occ.end === date);
}

/** 끝낸 체크인가 — 이체·납부는 낸 표시, 카드값은 체크 기록, 할 일 일정은 그 회차의 체크 */
export function markDone(data: Data, m: Mark): boolean {
  if (m.item) return m.item.paid;
  if (m.bill) return Boolean(findCheck(data.checks, m.bill.id));
  return m.event?.todo && m.occ ? Boolean(eventTodo(data, m.occ).check) : false;
}

/**
 * [from, to] 의 날짜별 표시. 월급날·카드 결제일·고정비/저축 이체일은 가계부 달(기간)마다 계산해서 날짜로 놓는다.
 * 기간 일정은 걸친 날마다 넣는다.
 */
export function marksIn(data: Data, from: string, to: string): Map<string, Mark[]> {
  const s = data.settings;
  const out = new Map<string, Mark[]>();
  const add = (m: Mark) => {
    if (m.date < from || m.date > to) return;
    out.set(m.date, [...(out.get(m.date) ?? []), m]);
  };
  // 다음 달 플랜에 드는 월급(migrations/023)은 그 전 달력 달에 들어오니 한 달 더 본다 — 범위 밖 날짜는 add 가 거른다
  for (let key = monthOf(from, s.cycle_start); key <= nextKey(monthOf(to, s.cycle_start)); key = nextKey(key)) {
    const row = monthRow(data, key);
    for (const p of ["a", "b"] as const) {
      const income = row ? (p === "a" ? row.income_a : row.income_b) : p === "a" ? s.salary_a : s.salary_b;
      const date = paydayDate(key, s, p);
      const nominal = paydayNominal(key, s, p);
      add({ kind: "payday", month: key, date, title: `${nameOf(s, p)} 월급날`, amount: income > 0 ? income : null, owner: p, nominal: nominal !== date ? nominal : undefined });
    }
    for (const b of cardBills(data, key)) {
      if (!b.dueDate || b.dueAmount <= 0) continue;
      add({ kind: "card", date: b.dueDate, title: `${b.card.name} 결제`, amount: b.dueAmount, owner: b.card.owner, bill: { id: checkId("card", key, b.card.id), month: key } });
    }
    if (row) {
      for (const i of itemsOf(data, key)) {
        if (!i.due_day || !needsPayCheck(i)) continue;
        // 나눠 내는 공동 항목은 두 사람 몫이 따로 보인다
        add({ kind: "item", date: dateInMonth(key, i.due_day, s.cycle_start), title: i.pair_id ? `${i.name} (${nameOf(s, i.payer)} 몫)` : i.name, amount: i.amount, owner: i.payer, item: i });
      }
    }
  }
  for (const e of data.events) {
    for (const o of occurrences(e, from, to)) {
      for (let d = o.start > from ? o.start : from; d <= o.end && d <= to; d = addDays(d, 1)) {
        add({ kind: "event", date: d, title: e.title, amount: e.amount, owner: e.owner, event: e, occ: o });
      }
    }
  }
  for (const w of weddingDates(data)) {
    add({ kind: "wedding", date: w.date, title: w.title, amount: w.amount && w.amount.min === w.amount.max ? w.amount.max : null, owner: w.owner, wedding: w });
  }
  return out;
}

function nextKey(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** 그날 실제로 결제한 돈 (할부도 산 날 전액 — 가계부의 달별 예산과는 다르다) */
export function spentByDay(data: Data, from: string, to: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const x of data.spendings) if (x.date >= from && x.date <= to) out.set(x.date, (out.get(x.date) ?? 0) + x.amount);
  return out;
}

/** 달력 달(YYYY-MM)의 칸: 일요일부터 시작하는 주 단위, 앞뒤 달 날짜 포함 */
export function monthGrid(key: string): string[] {
  const [y, m] = key.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const start = new Date(y, m - 1, 1 - first.getDay());
  const last = new Date(y, m, 0);
  const cells = Math.ceil((first.getDay() + last.getDate()) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => ymd(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
}

/* ---------- 홈 화면 달력 위젯 ---------- */

/** 위젯 점 색: 일정은 입력한 사람, 월급날은 그 사람, 카드값·이체는 나갈 돈 (apps/mobile core calendar/WidgetCalendar.kt 의 Dot) */
type WidgetDot = "a" | "b" | "joint" | "out";

/** 위젯의 다가오는 것 하나 — s~e(포함), t 이름, c 색, n 시간·금액 글, in 들어올 돈, k 체크(1), d 끝낸 체크(1), f 저절로 나가는 고정비(1) */
interface WidgetUp {
  s: string;
  e: string;
  t: string;
  c: WidgetDot;
  n: string;
  in: boolean;
  k?: 1;
  d?: 1;
  f?: 1;
}

/** 위젯에 넘기는 달력 요약 — 이번 달 1일부터 다음 달 말일까지 (앱을 며칠 안 열어도 다가오는 것이 남게) */
export interface WidgetCalendar {
  from: string;
  to: string;
  days: Record<string, WidgetDot[]>;
  /** 날짜별 체크 [끝낸 수, 전체 수] — 체크가 있는 날만 */
  chk: Record<string, [number, number]>;
  up: WidgetUp[];
}

const dotOf = (m: Mark): WidgetDot => (m.kind === "event" ? (m.event?.owner ?? "joint") : m.kind === "payday" ? (m.owner === "b" ? "b" : "a") : "out");

/** 안드로이드 앱의 홈 화면 달력 위젯이 그릴 것 (위젯은 로그인이 없어 웹이 앱을 열어 둔 동안 넘긴다) */
export function widgetCalendar(data: Data, today: string): WidgetCalendar {
  const [y, m] = today.split("-").map(Number);
  const from = ymd(new Date(y, m - 1, 1));
  const to = ymd(new Date(y, m + 1, 0));
  const marks = marksIn(data, from, to);
  const days: Record<string, WidgetDot[]> = {};
  const chk: Record<string, [number, number]> = {};
  const up = new Map<string, { u: WidgetUp; order: number }>();
  for (const [date, ms] of [...marks.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const sorted = [...ms].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
    days[date] = [...new Set(sorted.map(dotOf))].slice(0, 3);
    const checks = sorted.filter((x) => isCheckOn(x, date));
    if (checks.length) chk[date] = [checks.filter((x) => markDone(data, x)).length, checks.length];
    for (const x of sorted) {
      // 기간 일정은 걸친 날마다 들어 있어서 한 번만
      const key = x.occ ? `${x.event!.id}:${x.occ.start}` : x.wedding ? `wedding:${x.wedding.key}` : `${x.kind}:${date}:${x.title}`;
      const end = x.occ?.end ?? date;
      if (end < today || up.has(key)) continue;
      // 체크(카드값·이체·납부·할 일)는 끝낸 것도 담는다 — 위젯이 줄을 긋고 흐리게 보인다
      const isCheck = x.kind === "card" || x.kind === "item" || x.kind === "wedding" || Boolean(x.event?.todo);
      // 들어올 돈은 +, 나갈 돈은 − (웹 금액 표기와 같다). 일정은 시간이 있으면 시간
      const money = x.amount ? `${x.kind === "payday" ? "+" : "−"}${numKo(x.amount)}` : "";
      const note = (x.kind === "event" && timeText(x.event!)) || money;
      const u: WidgetUp = { s: x.occ?.start ?? date, e: end, t: x.title, c: dotOf(x), n: note, in: x.kind === "payday" };
      if (isCheck) {
        u.k = 1;
        if (markDone(data, x)) u.d = 1;
        if (x.item?.group === "fixed" && (x.item.method === "account_auto" || x.item.method === "card_auto")) u.f = 1;
      }
      up.set(key, { u, order: ORDER[x.kind] });
    }
  }
  // 일정과 체크를 따로 열 개씩 — 체크가 많아도 일정이 밀려나지 않게
  const sorted = [...up.values()].sort((a, b) => a.u.s.localeCompare(b.u.s) || a.order - b.order);
  const events = sorted.filter((x) => !x.u.k).slice(0, 10);
  const todos = sorted.filter((x) => x.u.k).slice(0, 10);
  const list = [...events, ...todos].sort((a, b) => a.u.s.localeCompare(b.u.s) || a.order - b.order);
  return { from, to, days, chk, up: list.map((x) => x.u) };
}

/** 같은 날 안에서 일정 → 월급날 → 카드값 → 이체 순서 (달력 화면의 날짜 패널과 같다) */
const ORDER: Record<MarkKind, number> = { event: 0, payday: 1, card: 2, item: 3, wedding: 4 };

/* ---------- 일정 할 일 ---------- */

/** 일정 할 일 한 번 — 반복 일정은 회차마다 따로 끝낸다 (checks 의 event) */
export interface EventTodo {
  occ: Occurrence;
  /** checks id: `e:${가계부 달}:${일정 id}@${회차 시작일}` */
  id: string;
  month: string;
  check?: Check;
}

export function eventTodo(data: Data, occ: Occurrence): EventTodo {
  const month = monthOf(occ.start, data.settings.cycle_start);
  const id = checkId("event", month, `${occ.event.id}@${occ.start}`);
  return { occ, id, month, check: findCheck(data.checks, id) };
}

/** [from, to] 와 겹치는 할 일 일정들 */
export function eventTodos(data: Data, from: string, to: string): EventTodo[] {
  return data.events.filter((e) => e.todo).flatMap((e) => occurrences(e, from, to).map((o) => eventTodo(data, o)));
}

/* ---------- 기간 모아 보기 ---------- */

export interface Range {
  from: string;
  to: string;
}

/** day 가 든 주 (달력과 같이 일요일부터) */
export function weekOf(day: string): Range {
  const from = addDays(day, -parseYmd(day).getDay());
  return { from, to: addDays(from, 6) };
}

/** 달력 달 (1일 ~ 말일) */
export function calendarMonth(key: string): Range {
  const [y, m] = key.split("-").map(Number);
  return { from: `${key}-01`, to: ymd(new Date(y, m, 0)) };
}

/** 있는 날짜(YYYY-MM-DD)인가 — 주소와 기기에 남은 값을 그대로 믿지 않는다 */
export const isDay = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parseYmd(s)) === s;

/** 달을 넘길 때 고를 날: 같은 일자, 그 달에 없으면 말일 (1월 31일 → 2월 28일) */
export function dayInMonth(day: string, month: string): string {
  const { to } = calendarMonth(month);
  const same = `${month}${day.slice(7)}`;
  return same < to ? same : to;
}

/** 주소의 기간 (?from=…&to=…) — 있는 날짜가 아니거나 거꾸로면 없음 */
export function rangeOf(from: string | null, to: string | null): Range | null {
  return isDay(from) && isDay(to) && from <= to ? { from, to } : null;
}

/** 모아 보기 화면 주소 */
export function summaryHref(r: Range): string {
  return `/calendar/?from=${r.from}&to=${r.to}`;
}

/** 기간 날 수 (끝 날 포함) */
export function rangeDays(r: Range): number {
  return days(r.from, r.to) + 1;
}

function md(d: Date) {
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

/** "11월 1일 – 30일", "11월 30일 – 12월 6일", 하루면 "11월 3일 (화)", 올해가 아니면 해까지 */
export function rangeText({ from, to }: Range, thisYear: number): string {
  if (from === to) return dateWithDay(from);
  const a = parseYmd(from);
  const b = parseYmd(to);
  if (a.getFullYear() !== b.getFullYear() || a.getFullYear() !== thisYear) return `${a.getFullYear()}년 ${md(a)} – ${b.getFullYear()}년 ${md(b)}`;
  return a.getMonth() === b.getMonth() ? `${md(a)} – ${b.getDate()}일` : `${md(a)} – ${md(b)}`;
}

/** 끝낸 일 하나 (모아 보기) */
export interface Done {
  date: string;
  title: string;
  amount: number;
  by: Person | null;
}

export interface Summary {
  days: number;
  spent: number;
  spendings: Spending[];
  byOwner: Record<Owner, number>;
  /** 분류별 합 (큰 것부터). 분류가 없으면 category_id null */
  byCategory: { categoryId: string | null; owner: Owner; amount: number; count: number }[];
  done: Done[];
  events: Occurrence[];
}

/**
 * [from, to] 를 모아서: 쓴 돈(산 날 기준, 할부는 전액), 끝낸 일(이체·납부·카드값·정산·일정 할 일 — 끝낸 날 기준), 걸친 일정.
 * 끝낸 날은 폰의 날짜로 센다.
 */
export function summarize(data: Data, from: string, to: string): Summary {
  const spendings = data.spendings.filter((x) => x.date >= from && x.date <= to);
  const byOwner: Record<Owner, number> = { joint: 0, a: 0, b: 0 };
  const cats = new Map<string, Summary["byCategory"][number]>();
  for (const x of spendings) {
    byOwner[x.owner] += x.amount;
    // 분류 없는 개인 용돈은 사람마다 따로 (아이콘이 사람 색 지갑)
    const key = x.category_id ?? `none:${x.owner === "joint" ? "joint" : x.owner}`;
    const c = cats.get(key) ?? { categoryId: x.category_id, owner: x.owner, amount: 0, count: 0 };
    c.amount += x.amount;
    c.count++;
    cats.set(key, c);
  }

  const acc = new Map(data.accounts.map((a) => [a.id, a.name]));
  const inRange = (iso: string | null | undefined) => {
    if (!iso) return null;
    const d = ymd(new Date(iso));
    return d >= from && d <= to ? d : null;
  };
  const done: Done[] = [];
  for (const i of data.month_items) {
    const d = i.paid ? inRange(i.paid_at) : null;
    if (d) done.push({ date: d, title: i.pair_id ? `${i.name} (${nameOf(data.settings, i.payer)} 몫)` : i.name, amount: actualAmount(i), by: i.paid_by });
  }
  for (const c of data.checks) {
    const d = inRange(c.done_at);
    if (d) done.push({ date: d, title: checkTitle(data, c, acc), amount: c.amount, by: c.done_by });
  }
  done.sort((a, b) => b.date.localeCompare(a.date));

  const events = data.events.flatMap((e) => occurrences(e, from, to)).sort((a, b) => a.start.localeCompare(b.start));
  return {
    days: days(from, to) + 1,
    spent: byOwner.joint + byOwner.a + byOwner.b,
    spendings,
    byOwner,
    byCategory: [...cats.values()].sort((a, b) => b.amount - a.amount),
    done,
    events,
  };
}

/** 체크 id 로 무엇을 끝냈는지 (id 모양은 types.ts Check) */
function checkTitle(data: Data, c: Check, acc: Map<string, string>): string {
  const key = c.id.split(":").slice(2).join(":");
  const name = (id: string) => acc.get(id) ?? "지운 계좌";
  if (c.kind === "transfer") {
    const [from, to] = key.split(">");
    return `${name(from)} → ${name(to)} 이체`;
  }
  if (c.kind === "move") {
    const id = key.slice(2);
    if (key.startsWith("e:")) {
      const [from, to] = id.split(">");
      return `${name(from)} → ${name(to)} 미리 옮기기`;
    }
    if (key.startsWith("w:")) return `${(data.month_inflows ?? []).find((f) => f.id === id)?.name || "저축"}에서 꺼내기`;
    return `${data.month_items.find((i) => i.id === id)?.name ?? "대신 낸 돈"} 갚기`;
  }
  if (c.kind === "card") return `${name(key)} 결제 준비`;
  if (c.kind === "event") return data.events.find((e) => e.id === key.split("@")[0])?.title ?? "지운 일정";
  return "정산";
}

/* ---------- 시간 ---------- */

/** "19:30" → "오후 7시 30분" */
export function clockText(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}시${m ? ` ${m}분` : ""}`;
}

/** "오후 7시", "오후 7시~9시 30분", "오전 11시~오후 1시", "오후 6시까지". 시간이 없으면 "" */
export function timeText(e: Pick<CalEvent, "start_time" | "end_time">): string {
  const a = e.start_time ? clockText(e.start_time) : "";
  const b = e.end_time ? clockText(e.end_time) : "";
  if (a && b) return `${a}~${a.slice(0, 2) === b.slice(0, 2) ? b.slice(3) : b}`;
  return a || (b ? `${b}까지` : "");
}

const CLOCK = /(?:(오전|오후|아침|낮|저녁|밤|새벽)\s*)?(?:(\d{1,2})\s*시(?!간)(?:\s*(\d{1,2})\s*분|\s*(반))?|(\d{1,2}):(\d{2}))/y;
const MORNING = new Set(["오전", "아침", "새벽"]);

function hhmm(h: number, m: number): string {
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * pos 에서 시작하는 시각 하나 → 'HH:MM'. 오전·오후를 안 쓴 "N시"는 inherit(범위의 앞 시각)를 따르고,
 * 그것도 없으면 쓰는 지금에 맞춘다: 오전 그 시각이 아직 안 지났으면 오전, 지났으면 오후 (지금 2시에 "5시" → 오후 5시).
 */
function clockAt(text: string, pos: number, nowMin: number, inherit?: string): { hm: string; end: number; meridiem?: string } | null {
  CLOCK.lastIndex = pos;
  const m = CLOCK.exec(text);
  if (!m) return null;
  let h = Number(m[2] ?? m[5]);
  const min = m[4] ? 30 : Number(m[3] ?? m[6] ?? 0);
  if (h > 24 || min > 59) return null;
  const meridiem = m[1] ?? (m[2] ? inherit : undefined);
  if (meridiem && MORNING.has(meridiem)) h = h === 12 ? 0 : h;
  else if (meridiem === "밤" && h === 12) h = 0;
  else if (meridiem) h = h < 12 ? h + 12 : h;
  else if (m[2] && h >= 1 && h <= 12) h = (h % 12) * 60 + min >= nowMin ? h % 12 : (h % 12) + 12;
  return { hm: hhmm(h % 24, min), end: CLOCK.lastIndex, meridiem };
}

/** 제목 속 시간 하나 — index~end 가 그 글자. closed: 뒤에 빈칸이 와서(띄어 써서) 시간 칸으로 옮길 때 */
/** 제목에서 찾은 시간 글자를 떼어 낸 제목과, 떼어 낸 자리(커서를 둘 곳) — 일정 시트·바로 쓰기가 같이 쓴다 */
export function cutTime(text: string, hit: TimeHit): { text: string; at: number } {
  const before = text.slice(0, hit.index).trimEnd();
  const head = before ? `${before} ` : "";
  return { text: head + text.slice(hit.end).trimStart(), at: head.length };
}

export interface TimeHit {
  index: number;
  end: number;
  text: string;
  /** 'HH:MM' — "6시까지"처럼 끝만 쓰면 null */
  start: string | null;
  until: string | null;
  closed: boolean;
}

/**
 * 제목에서 처음 나온 시간: "오후5시", "5시", "오전 5시40분", "5시 반", "19:30", "오후 7시~9시", "7시부터 9시까지", "6시까지"(끝만).
 * 낱말 한가운데("2시즌", "3시간")는 시간으로 보지 않는다.
 */
export function findTime(text: string, now: Date): TimeHit | null {
  const nowMin = now.getHours() * 60 + now.getMinutes();
  for (let i = 0; i < text.length; i++) {
    // 숫자 한가운데(예: 2026)에서는 시작하지 않는다
    if (/\d/.test(text[i - 1] ?? "")) continue;
    const a = clockAt(text, i, nowMin);
    if (!a) continue;
    let end = a.end;
    let start: string | null = a.hm;
    let until: string | null = null;
    const sep = /\s*(?:부터|~|-|–)\s*/y;
    sep.lastIndex = end;
    if (sep.exec(text)) {
      const b = clockAt(text, sep.lastIndex, nowMin, a.meridiem);
      if (b) {
        const bh = Number(b.hm.slice(0, 2));
        until = b.hm < a.hm && bh < 12 ? hhmm(bh + 12, Number(b.hm.slice(3))) : b.hm;
        end = b.end;
      }
    }
    const tail = /\s*(부터|까지|에|쯤)/y;
    tail.lastIndex = end;
    const t = tail.exec(text);
    if (t) {
      end = tail.lastIndex;
      if (t[1] === "까지" && !until) {
        until = start;
        start = null;
      }
    }
    const next = text[end];
    if (next !== undefined && !/[\s,.!?~\-–)]/.test(next)) continue;
    return { index: i, end, text: text.slice(i, end), start, until, closed: next !== undefined && /\s/.test(next) };
  }
  return null;
}
