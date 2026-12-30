"use client";

import { useSyncExternalStore } from "react";

let on = false;
const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};

/** 플랜·체크가 결혼 준비를 보이고 있나. 두 화면이 같이 쓰고, 다른 화면으로 나가면 한 달 살림으로 돌아온다(Shell) */
export const useWeddingView = () => useSyncExternalStore(subscribe, () => on, () => false);

export function showWedding(next: boolean) {
  if (on === next) return;
  on = next;
  listeners.forEach((notify) => notify());
}
