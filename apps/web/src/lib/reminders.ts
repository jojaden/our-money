// 안드로이드 앱이 스스로 띄우는 폰 알림 목록. 로그인은 웹에만 있어서, 웹이 앱을 열어 둔 동안 앞으로 35일의 알림을 넘기고
// 폰이 그 시각에 띄운다 (apps/mobile androidApp remind/Reminders.kt). 앱을 다시 열면 새 목록으로 바뀐다.
// - 일정 미리 알림: 일정 시트에서 고른 며칠 전(remind_days) 아침 9시. 내 일정과 공동 일정만, 끝낸 할 일은 빼고
// - 월급날 아침 9시: 내 월급날, 그날 옮길 돈
// - 나갈 돈 전날 저녁 8시: 내일 저절로 나가는 고정비·저축과 카드값 (나와 공동 몫, 아직 나갔다고 표시하지 않은 것)
// - 오늘 요약 아침 8시: 그날 시작하는 내 일정·공동 일정(끝낸 할 일 빼고)과 그날 기한인 나갈 돈을 한 알림으로.
//   당일(0일 전) 일정 미리 알림도 함께 넘기고, 같은 날 요약을 실제로 띄웠으면 폰이 건너뛴다(core remind/Reminder.kt) — 띄웠는지는 폰만 안다.
// - 결혼 준비 전날 저녁 8시와 그날 요약: 낼 날이 된 결제와 할 일의 이름만(금액은 넣지 않는다). 설치된 앱이 아는 due·check 로 보낸다
//   ch 는 예전 앱도 아는 event·due 를 쓰고, 새 앱은 id 의 "t:" 를 보고 '오늘 요약' 채널로 띄운다.

import type { CalEvent, Data, Person } from "./types";
import type { PaydayGroup, Task } from "./tasks";
import { addDays, eventTodo, occurrences, timeText } from "./calendar";
import { cardBills, checkId, findCheck, monthRow, nameOf, paydayDate } from "./calc";
import { dateWithDay, num, parseYmd, ymd } from "./format";
import { weddingDates } from "./wedding";

export interface Reminder {
  /** 같은 알림이면 다시 보내도 같은 id (폰이 한 번만 띄운다) */
  id: string;
  /** 'YYYY-MM-DDTHH:MM' 폰 시간 */
  at: string;
  /** 폰 알림 채널 — 사람이 종류마다 끌 수 있다 */
  ch: "event" | "payday" | "due";
  title: string;
  body: string;
  /** 누르면 열 화면 */
  open: "calendar" | "check";
}

const DAYS = 35;
const MORNING = "09:00";
const EVENING = "20:00";
const EARLY = "08:00";

/** 그달의 월급날·나갈 돈 (useTasks 의 결과 — 아직 만들지 않은 달이면 비어 있다) */
export interface MonthTasks {
  /** 가계부 달 'YYYY-MM' */
  month: string;
  paydays: PaydayGroup[];
  pays: Task[];
  /** 저절로 나가는 고정비 */
  fixed: Task[];
  bills: Task[];
}

const mine = (me: Person, who: Person | "joint") => who === me || who === "joint";

/** 나갈 돈 하나 */
interface Due {
  key: string;
  name: string;
  card: boolean;
  amount: number;
  due: string;
}

/** 그달에 나갈 돈 (내 몫과 공동, 아직 나가지 않은 것). 아직 만들지 않은 달도 카드값은 이미 쓴 돈이라 정해져 있다 */
function duesOf(data: Data, me: Person, m: MonthTasks): Due[] {
  if (!monthRow(data, m.month))
    return cardBills(data, m.month).flatMap((b) => {
      const key = checkId("card", m.month, b.card.id);
      return b.dueDate && b.dueAmount > 0 && mine(me, b.card.owner) && !findCheck(data.checks, key) ? [{ key, name: b.card.name, card: true, amount: b.dueAmount, due: b.dueDate }] : [];
    });
  return [...m.pays, ...m.fixed, ...m.bills].flatMap((t) =>
    t.done || !t.due || !mine(me, t.person) ? [] : [{ key: t.key, name: t.kind === "card" ? t.bill!.card.name : t.title, card: t.kind === "card", amount: t.amount, due: t.due }],
  );
}

/** 아침 알림(9시)이면 늦는 당일 일정 — 시작 한 시간 전에 알린다 */
const early = (e: CalEvent) => e.remind_days === 0 && e.start_time !== null && e.start_time < "10:00";

function hourBefore(day: string, time: string): { day: string; time: string } {
  const [h, min] = time.split(":").map(Number);
  const d = parseYmd(day);
  d.setHours(h - 1, min);
  return { day: ymd(d), time: `${String(d.getHours()).padStart(2, "0")}:${String(min).padStart(2, "0")}` };
}

export function reminders(data: Data, me: Person, today: string, months: MonthTasks[]): Reminder[] {
  const until = addDays(today, DAYS);
  const out: Reminder[] = [];

  for (const e of data.events) {
    if (e.remind_days === null || !mine(me, e.owner)) continue;
    for (const o of occurrences(e, addDays(today, e.remind_days), addDays(until, e.remind_days))) {
      const { day, time } = early(e) ? hourBefore(o.start, e.start_time!) : { day: addDays(o.start, -e.remind_days), time: MORNING };
      if (day < today || day > until || o.start < today) continue;
      if (e.todo && eventTodo(data, o).check) continue;
      const when = e.remind_days === 0 && day === o.start ? "오늘" : e.remind_days <= 1 ? "내일" : `D-${e.remind_days}`;
      out.push({
        id: `e:${e.id}@${o.start}:${e.remind_days}`,
        at: `${day}T${time}`,
        ch: "event",
        title: `${when} · ${e.title}`,
        body: [dateWithDay(o.start), timeText(e)].filter(Boolean).join(" · "),
        open: "calendar",
      });
    }
  }

  const seen = new Set<string>();
  for (const m of months) {
    // 월급날은 그달을 아직 만들지 않았어도 알린다 (옮길 돈은 만든 달에만 있다)
    const date = paydayDate(m.month, data.settings, me);
    if (date >= today && date <= until && !seen.has(date)) {
      seen.add(date);
      const g = m.paydays.find((x) => x.person === me);
      const left = (g?.transfers ?? []).filter((t) => !t.done && !t.early);
      const sum = left.reduce((a, t) => a + t.amount, 0);
      out.push({
        id: `p:${me}:${date}`,
        at: `${date}T${MORNING}`,
        ch: "payday",
        title: `${nameOf(data.settings, me)} 월급날이에요`,
        body: left.length > 0 ? `오늘 옮길 돈 ${left.length}건 · ${num(sum)}원` : "오늘 월급이 들어와요",
        open: "check",
      });
    }
  }

  // 같은 날 나갈 돈은 한 알림으로
  const byDay = new Map<string, Due[]>();
  for (const d of months.flatMap((m) => duesOf(data, me, m))) {
    if (d.due < today || d.due > addDays(until, 1)) continue;
    const list = byDay.get(d.due) ?? [];
    if (!list.some((x) => x.key === d.key)) byDay.set(d.due, [...list, d]);
  }
  for (const [due, list] of byDay) {
    if (due === today) continue;
    const sum = list.reduce((a, t) => a + t.amount, 0);
    const names = list.slice(0, 2).map((t) => `${t.name} ${num(t.amount)}원`);
    out.push({
      id: `d:${me}:${due}`,
      at: `${addDays(due, -1)}T${EVENING}`,
      ch: "due",
      title: `내일 나갈 돈 ${list.length}건 · ${num(sum)}원`,
      body: `${names.join(" · ")}${list.length > 2 ? ` 외 ${list.length - 2}건` : ""}`,
      open: "check",
    });
  }

  const wedding = new Map<string, string[]>();
  for (const w of weddingDates(data)) {
    if (w.date < today || w.date > addDays(until, 1) || !mine(me, w.owner)) continue;
    wedding.set(w.date, [...(wedding.get(w.date) ?? []), w.title]);
  }
  for (const [due, names] of wedding) {
    if (due === today) continue;
    out.push({
      id: `w:${me}:${due}`,
      at: `${addDays(due, -1)}T${EVENING}`,
      ch: "due",
      title: `내일 결혼 준비 ${names.length}건`,
      body: `${names.slice(0, 2).join(" · ")}${names.length > 2 ? ` 외 ${names.length - 2}건` : ""}`,
      open: "check",
    });
  }

  // 오늘 요약 — 그날 시작하는 일정과 그날 기한인 나갈 돈
  const day = new Map<string, { events: string[]; dues: Due[]; wedding: string[] }>();
  const at = (d: string) => day.get(d) ?? (day.set(d, { events: [], dues: [], wedding: [] }), day.get(d)!);
  for (const e of data.events) {
    if (!mine(me, e.owner) || early(e)) continue;
    for (const o of occurrences(e, today, until)) {
      if (o.start < today || o.start > until) continue;
      if (e.todo && eventTodo(data, o).check) continue;
      at(o.start).events.push(e.title);
    }
  }
  for (const [d, list] of byDay) if (d <= until) at(d).dues.push(...list);
  for (const [d, list] of wedding) if (d <= until) at(d).wedding.push(...list);
  for (const [d, { events, dues, wedding }] of day) {
    if (events.length === 0 && dues.length === 0 && wedding.length === 0) continue;
    const head = [events.length > 0 && `일정 ${events.length}개`, dues.length > 0 && `나갈 돈 ${dues.length}건 · ${num(dues.reduce((a, t) => a + t.amount, 0))}원`, wedding.length > 0 && `결혼 준비 ${wedding.length}건`].filter(Boolean).join(" · ");
    const names = [...events, ...dues.map((t) => (t.card ? `${t.name} 카드값` : t.name)), ...wedding];
    out.push({
      id: `t:${me}:${d}`,
      at: `${d}T${EARLY}`,
      ch: events.length > 0 ? "event" : "due",
      title: `오늘 ${head}`,
      body: `${names.slice(0, 3).join(" · ")}${names.length > 3 ? ` 외 ${names.length - 3}개` : ""}`,
      open: events.length > 0 ? "calendar" : "check",
    });
  }

  return out.sort((a, b) => a.at.localeCompare(b.at)).slice(0, 80);
}

/** 요약과 당일 미리 알림을 스스로 가리지 못하는 예전 앱에는 요약이 있는 날(오늘 빼고)의 당일 9시 알림을 빼고 넘긴다 */
export function forOldApp(list: Reminder[], today: string): Reminder[] {
  const day = (r: Reminder) => r.at.slice(0, 10);
  const summed = new Set(list.filter((r) => r.id.startsWith("t:")).map(day));
  return list.filter((r) => !(r.id.startsWith("e:") && r.id.endsWith(":0") && r.at.endsWith(MORNING) && day(r) !== today && summed.has(day(r))));
}
