import type { Person, Spending } from "./types";

export type DayPart = "day" | "night";

/** "12월 18일" — 홈 위쪽 막대의 오늘, 기간 끝 날짜 */
export function dateText(ymd: string): string {
  const [, m, d] = ymd.split("-").map(Number);
  return `${m}월 ${d}일`;
}

/** 기기 현지 06시부터 18시 전까지 낮 — 화면 테마(밝게·어둡게)와는 따로 정한다 */
export function dayPart(at: Date): DayPart {
  const h = at.getHours();
  return h >= 6 && h < 18 ? "day" : "night";
}

/** 다음 06시·18시까지 남은 시간(ms). 그때 한 번만 풍경을 바꾼다 */
export function msToNextPart(at: Date): number {
  const next = new Date(at);
  const h = at.getHours();
  next.setHours(h < 6 ? 6 : h < 18 ? 18 : 30, 0, 0, 0);
  return next.getTime() - at.getTime();
}

export interface PayerDay {
  total: number;
  /** 최근 기록부터 */
  items: Spending[];
}

/**
 * 오늘 쓴 돈 — 거래일이 오늘인 지출을 실제로 결제한 사람(paid_by)별로 모은다. 비용 귀속(owner)과는 다르다.
 * 할부는 월 배분액이 아니라 승인일의 결제 금액 그대로 센다.
 */
export function todayByPayer(spendings: readonly Spending[], today: string): Record<Person, PayerDay> {
  const out: Record<Person, PayerDay> = { a: { total: 0, items: [] }, b: { total: 0, items: [] } };
  for (const s of spendings) {
    if (s.date !== today) continue;
    out[s.paid_by].total += s.amount;
    out[s.paid_by].items.push(s);
  }
  for (const p of [out.a, out.b]) p.items.sort((x, y) => y.created_at.localeCompare(x.created_at) || y.id.localeCompare(x.id));
  return out;
}

/** 새 지출 저장이 서버에서 끝났을 때(Receipt) 홈 장부에 알리는 창 이벤트 */
export const LANDED_EVENT = "om:spending-landed";
/** 새 오늘 지출을 보내기 직전(SpendingSheet) — 장부가 그 면의 보이는 값을 기록지가 들어올 때까지 붙잡는다 */
export const SAVING_EVENT = "om:spending-saving";
/** 보낸 지출이 저장되지 않음(보관·거절·충돌) — 붙잡은 값을 바로 놓는다 */
export const UNSAVED_EVENT = "om:spending-unsaved";

export interface Landing {
  id: string;
  date: string;
  payer: Person;
  memo: string;
  amount: number;
}

/**
 * 기록지를 띄울지: 오늘 거래일이고, 이 기록으로 처음이며(재전송·동기화로 다시 오면 안 띄운다),
 * 다른 기록지가 내려오는 중이 아니고(연속 입력), 움직임 줄이기가 아닐 때만.
 */
export function shouldLand(l: Pick<Landing, "id" | "date">, today: string, seen: ReadonlySet<string>, busy: boolean, reduced: boolean): boolean {
  return l.date === today && !seen.has(l.id) && !busy && !reduced;
}

/**
 * 함께 돌아보기 알림: 기기 현지 달력의 말일에만, 그 달력 달("2026-12")을 돌아본다.
 * 가계부 기간(cycle_start)과 따로 — 기간이 25일에 시작해도 12월 31일에는 다음 가계부 달이 아니라 12월을 연다.
 */
export function recapMonthOn(today: string): string | null {
  const [y, m, d] = today.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return d === last ? today.slice(0, 7) : null;
}
