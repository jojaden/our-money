// 달력 보기 — 전체(일정 + 체크 고리 띠) · 일정만 · 체크만. 기기마다 따로(localStorage) 기억한다.
// 일정과 체크가 한 칸에 섞여 많을 때 한쪽만 이름까지 읽을 수 있게 하는 스위치다.

import { useSyncExternalStore } from "react";

export type CalLayer = "all" | "event" | "check";

export const CAL_LAYER_KEY = "our-money-cal-layer";

/** 눌러서 바꾸는 순서 */
export const CAL_LAYER_NEXT: Record<CalLayer, CalLayer> = { all: "check", check: "event", event: "all" };
export const CAL_LAYER_NAME: Record<CalLayer, string> = { all: "일정과 체크", event: "일정만", check: "체크만" };

const listeners = new Set<() => void>();
const isLayer = (v: unknown): v is CalLayer => v === "all" || v === "event" || v === "check";

function read(): CalLayer {
  try {
    const v = localStorage.getItem(CAL_LAYER_KEY);
    return isLayer(v) ? v : "all";
  } catch {
    return "all";
  }
}

export function setCalLayer(v: CalLayer) {
  try {
    localStorage.setItem(CAL_LAYER_KEY, v);
  } catch {}
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** 지금 달력 보기 — 미리 그린 HTML 은 전체로 본다 */
export function useCalLayer(): CalLayer {
  return useSyncExternalStore(subscribe, read, () => "all" as const);
}
