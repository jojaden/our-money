"use client";

import { useSyncExternalStore } from "react";

const CHANGED = "calendarview";
const isWeek = () => Boolean(window.history.state?.calWeek);
let leaving = false;

const subscribe = (notify: () => void) => {
  window.addEventListener("popstate", notify);
  window.addEventListener(CHANGED, notify);
  return () => {
    window.removeEventListener("popstate", notify);
    window.removeEventListener(CHANGED, notify);
  };
};

/** 달력이 주간 보기인가. 주간은 월간 위에 쌓은 뒤로 가기 한 단계(history 의 calWeek)이고, 날짜·주를 옮겨도 더 쌓지 않는다 */
export const useWeekView = () => useSyncExternalStore(subscribe, isWeek, () => false);

/**
 * useBackToClose 는 '열린 시트' 표시를 남겨 다른 화면으로 가는 길을 막으므로 쓰지 않는다 (useHomeDay 와 같다).
 * 월간은 새로 쌓지 않고 뒤로 간다 — 쌓으면 그다음 뒤로 가기가 주간을 다시 연다.
 */
export function showWeek(week: boolean) {
  // 뒤로 가기는 늦게 끝난다. 그 사이 또 누르면 달력을 벗어난다
  if (leaving || week === isWeek()) return;
  if (week) {
    window.history.pushState({ ...window.history.state, calWeek: true }, "");
    window.dispatchEvent(new Event(CHANGED));
    return;
  }
  leaving = true;
  window.addEventListener("popstate", () => (leaving = false), { once: true });
  window.history.back();
}
