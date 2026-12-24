"use client";

import { usePathname } from "next/navigation";
import { currentMonth } from "./calc";
import { dayInMonth } from "./calendar";
import { useStore } from "./store";

/**
 * 지금 화면이 보는 달과 그 달을 바꾸는 법. 달력은 1일~말일이고 나머지 화면은 가계부 월(시작일~전날)이라 따로 둔다 —
 * 시작일이 25일이면 12월 26일의 가계부는 1월이지만 달력의 오늘은 12월이다.
 */
export function useShownMonth() {
  const { data, month, setMonth, today, calDay, setCalDay } = useStore();
  if (usePathname()?.startsWith("/calendar")) {
    return { month: calDay.slice(0, 7), now: today.slice(0, 7), setMonth: (m: string) => setCalDay(dayInMonth(calDay, m)), toNow: () => setCalDay(today) };
  }
  const now = data ? currentMonth(data.settings.cycle_start, today) : month;
  return { month, now, setMonth, toNow: () => setMonth(now) };
}
