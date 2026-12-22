import { currentMonth, periodOf } from "./calc";
import { addDays, weekOf } from "./calendar";
import { monthDay, num, numKo } from "./format";

/** 날을 고르지 않았을 때 보이는 날 — 이번 가계부 월은 오늘, 다른 월은 그 기간의 마지막 날 */
export function defaultDay(month: string, cycleStart: number, today: string): string {
  return month === currentMonth(cycleStart, today) ? today : periodOf(month, cycleStart).last;
}

export function weekTitle(day: string, today: string): string {
  const from = weekOf(day).from;
  const now = weekOf(today).from;
  if (from === now) return "이번 주";
  if (from === addDays(now, -7)) return "지난주";
  if (from === addDays(now, 7)) return "다음 주";
  return `${monthDay(from)} 주간`;
}

/** 좁은 칸의 금액을 단위 묶음("13만" "2천")으로, 묶음은 다시 줄이 바뀌어도 되는 자리(쉼표 뒤, 단위 앞)로 나눈다. 다섯 자리까지는 숫자 그대로 */
export function dayAmountParts(n: number): string[][] {
  return (n < 100_000 ? num(n) : numKo(n)).split(" ").map((unit) => unit.match(/[^,억만천]+,?|[억만천]/g) ?? []);
}
