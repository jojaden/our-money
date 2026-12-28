// 체크 화면의 묶음 — 할 일을 보낼 것·저절로 나가는 것·끝낸 것으로 나누고, 줄에 쓸 말을 만든다.
import type { Data, Person } from "./types";
import { nameOf, salaryAccount } from "./calc";
import { iga, monthDay, monthLabel, num, ro } from "./format";
import { byUrgency, waiting, type Task } from "./tasks";

export interface CheckGroups {
  /** 내가 지금 보낼 것 — 급한 것부터 */
  now: Task[];
  /** 내 월급날이 아직 안 온 것 */
  later: Task[];
  /** 상대가 보낼 것 */
  theirs: Task[];
  /** 저절로 나가는 날이 지나 나갔는지 물을 것 */
  ask: Task[];
  /** 저절로 나갈 것 */
  soon: Task[];
  done: Task[];
}

/** 보낸 뒤 늘어난 금액 — 끝낸 줄은 그대로 두고 차액만 따로 보낸다. 체크가 새로 생기지 않으니 건수에는 넣지 않는다 */
export const isMore = (t: Task) => t.key.endsWith(":more");

function moreOf(t: Task): Task[] {
  if (!t.done || !t.settleDrift || !t.gap || t.gap <= 0) return [];
  return [{
    ...t, key: `${t.key}:more`, amount: t.gap, sub: `${num(t.amount - t.gap)}원 보낸 뒤 금액이 늘었어요`, due: null, payday: undefined,
    done: false, doneBy: null, transfer: undefined, drift: undefined, gap: undefined, settleDrift: undefined, warn: undefined, toggle: t.settleDrift,
  }];
}

/** notYet: 오늘 "아직이요"라고 답한 것 */
export function checkGroups(tasks: Task[], me: Person, today: string, notYet: (key: string) => boolean = () => false): CheckGroups {
  const g: CheckGroups = { now: [], later: [], theirs: [], ask: [], soon: [], done: [] };
  const send = (t: Task) => (t.person !== me ? g.theirs : waiting(t, today) ? g.later : g.now).push(t);
  for (const t of tasks) {
    if (t.done) {
      const more = moreOf(t);
      // 차액을 따로 보내니 끝낸 줄에는 이미 보낸 금액만 남긴다
      g.done.push(more.length ? { ...t, amount: t.amount - t.gap!, drift: undefined, settleDrift: undefined } : t);
      more.forEach(send);
    } else if (t.kind === "transfer" || t.kind === "settle") send(t);
    else (t.due !== null && t.due < today && !notYet(t.key) ? g.ask : g.soon).push(t);
  }
  const mineFirst = (a: Task, b: Task) => Number(a.person !== "joint" && a.person !== me) - Number(b.person !== "joint" && b.person !== me) || byUrgency(a, b);
  g.ask.sort(mineFirst);
  g.soon.sort(mineFirst);
  for (const k of ["now", "later", "theirs", "done"] as const) g[k].sort(byUrgency);
  return g;
}

/** 어디로 보내는지 — "현빈 ISA로 보내기". 월급날이 지났으면 결제일이 더 빨랐어도 "미리"가 아니다 */
export function sendTitle(t: Task, data: Data, today: string): string {
  const s = data.settings;
  const more = isMore(t) ? "더 " : "";
  if (t.kind === "settle") return t.settlement ? `${nameOf(s, t.settlement.to)}에게 ${more}보내기` : t.title;
  if (t.pull) return `${t.from}에서 ${more}꺼내기`;
  if (t.route && !t.route.to) {
    return t.transfer?.viaSalaryOf ? `${nameOf(s, t.transfer.viaSalaryOf)} 월급통장으로 보내기` : `${t.sub} 옮기기`;
  }
  return t.to ? `${ro(t.to)} ${t.early && !t.fronted && t.payday! > today ? "미리 " : more}보내기` : t.title;
}

/** 왜 보내는지 — from 을 켜면 어느 통장에서 보내는지도 */
export function sendWhy(t: Task, data: Data, from: boolean): string {
  if (t.kind === "settle" && !isMore(t)) return "공동으로 쓴 돈을 먼저 내준 만큼";
  if (t.pull) return `${ro(t.to ?? "")}${isMore(t) ? ` · ${t.sub}` : ""}`;
  const where = t.route?.from && (from || t.route.from !== salaryAccount(data.settings, t.person as Person)) ? `${t.from}에서` : "";
  const unknown = t.route && !t.route.to && !t.transfer?.viaSalaryOf;
  return [where, unknown ? "어느 통장으로 보낼지 아직 안 정했어요" : t.sub].filter(Boolean).join(" · ");
}

/** 언제까지인지 — 결제일이 월급날보다 빨라도 월급이 들어온 뒤에야 보낼 수 있으니, 그때는 월급날로 말한다 */
export function sendWhen(t: Task, today: string): { text: string; late: boolean } {
  if (isMore(t)) return { text: "금액이 늘었어요", late: false };
  if (waiting(t, today)) return { text: `${monthDay(t.payday!)} 월급날`, late: false };
  if (!t.due) return { text: "", late: false };
  const payday = !t.early && t.payday && t.due < t.payday ? t.payday : null;
  const day = payday ?? t.due;
  if (day === today) return { text: payday ? "오늘 월급날" : "오늘까지", late: false };
  if (day < today) return { text: payday ? `${monthDay(day)} 월급날 지남` : `${monthDay(day)} 기한 지남`, late: true };
  return { text: `${monthDay(day)}까지`, late: false };
}

/** 저절로 나가는 것의 보조 줄 */
export function autoWhy(t: Task, data: Data, today: string): string {
  const s = data.settings;
  const who = t.person !== "joint" ? nameOf(s, t.person) : "";
  const when = !t.due ? "날짜 미정" : t.due < today ? `${monthDay(t.due)} 출금` : t.due === today ? "오늘 나가요" : `${monthDay(t.due)}에 나가요`;
  const account = t.bill ? (t.bill.billing ? `${t.bill.billing.name}에 있어야 해요` : "결제 계좌를 아직 안 정했어요") : "";
  return [who, when, t.due && t.due < today ? "" : account].filter(Boolean).join(" · ");
}

/** 저절로 나가는 것의 이름 */
export const autoTitle = (t: Task) => t.bill?.card.name ?? t.title;

/** 끝냈다고 알리는 말 */
export function doneText(t: Task, data: Data, today: string): string {
  const won = `${num(t.amount)}원`;
  if (t.kind === "event") return `${t.title} 끝냈어요`;
  if (t.pull) return `${t.from}에서 ${won} 꺼냈어요`;
  if (t.kind === "transfer" || t.kind === "settle") return `${sendTitle(t, data, today).replace(/ (미리 |더 )?(보내기|옮기기)$/, "")} ${won} 보냈어요`;
  return `${autoTitle(t)} ${won} 나갔어요`;
}

/** 맨 위 금액의 이름 — 지난달과 다음 달에는 '지금'이 없다 */
export function heroLabel(g: CheckGroups, month: string, current: string): string {
  const left = g.now.length + g.later.length > 0;
  if (month < current && left) return `${monthLabel(month)}에 남은 돈`;
  if (!g.now.length && g.later.length) return `${monthDay(g.later[0].payday!)} 월급날에 보낼 돈`;
  return month === current && left ? "내가 보낼 돈" : `${monthLabel(month)}에 보낼 돈`;
}

/** 막대 왼쪽 글 — 내가 보낼 것이 없으면 다음으로 볼 것을 말한다 */
export function leftText(g: CheckGroups, otherName: string): string {
  const n = g.now.length + g.later.length;
  if (n) return `${n}건 남았어요`;
  if (g.ask.length) return `나갔는지 확인할 것 ${g.ask.length}건`;
  if (g.theirs.length) return `${iga(otherName)} 보낼 것 ${g.theirs.length}건`;
  return g.soon.length ? `곧 나갈 돈 ${g.soon.length}건` : "";
}

/** 그 할 일을 앞에 세운 체크 화면 — 주소에는 id 만 남긴다 */
export const taskHref = (key: string) => `/check/?task=${encodeURIComponent(key)}`;

/** 주소가 가리키는 할 일. 항목 id 로 왔으면 그 항목이 든 이체를 찾고, 없으면 undefined */
export const wantedTask = (tasks: Task[], key: string | null): Task | undefined =>
  key ? tasks.find((t) => t.key === key) ?? tasks.find((t) => t.transfer?.parts.some((p) => p.item.id === key)) : undefined;
