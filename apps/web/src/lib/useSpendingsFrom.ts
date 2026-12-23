"use client";

import { useEffect, useState } from "react";
import { useData } from "./store";

/** from 부터의 지출을 불러오고 다 있는지 알려 준다. 다 오기 전의 합계는 0원이 아니라 모르는 값이다 */
export function useSpendingsFrom(from: string) {
  const { spendingsSince, loadSpendingsFrom, reload, error } = useData();
  const [missed, setMissed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const ready = spendingsSince !== null && spendingsSince <= from;
  const older = spendingsSince !== null && !ready;
  useEffect(() => {
    if (!older) return;
    let live = true;
    void loadSpendingsFrom(from).then((ok) => {
      if (live) setMissed(ok ? null : from);
    });
    return () => {
      live = false;
    };
  }, [older, from, attempt, loadSpendingsFrom]);
  const failed = older ? missed === from : Boolean(error);
  return {
    state: ready ? ("ready" as const) : failed ? ("failed" as const) : ("loading" as const),
    retry: () => {
      setMissed(null);
      if (older) setAttempt((n) => n + 1);
      else void reload();
    },
  };
}

export type SpentState = ReturnType<typeof useSpendingsFrom>;
