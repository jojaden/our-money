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
