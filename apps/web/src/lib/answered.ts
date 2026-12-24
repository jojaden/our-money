import { useSyncExternalStore } from "react";

/** 한 번 답한 물음 — 이 기기에만 남긴다(최근 100개). 값은 답한 것 또는 본 시각 */
const KEY = "our-money-plan-answered";
let cache: [string, string][] | null = null;
const listeners = new Set<() => void>();

function read(): [string, string][] {
  if (cache) return cache;
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    cache = Array.isArray(v) ? v.filter((x): x is [string, string] => Array.isArray(x) && typeof x[0] === "string" && typeof x[1] === "string") : [];
  } catch {
    cache = [];
  }
  return cache;
}

export function answer(key: string, value = "1") {
  cache = [[key, value] as [string, string], ...read().filter(([k]) => k !== key)].slice(0, 100);
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // 저장이 막혀도 이번 실행 동안은 다시 묻지 않는다
  }
  listeners.forEach((f) => f());
}

const EMPTY: [string, string][] = [];
export function useAnswered(): (key: string) => string | undefined {
  const list = useSyncExternalStore(
    (on) => {
      listeners.add(on);
      return () => listeners.delete(on);
    },
    read,
    () => EMPTY,
  );
  return (key) => list.find(([k]) => k === key)?.[1];
}
