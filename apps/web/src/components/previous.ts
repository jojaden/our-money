"use client";

import { useEffect, useState } from "react";
import { useData } from "@/lib/store";

/** 지난달과 견주려면 그 기록이 다 와 있어야 한다 */
export function usePreviousReady(start: string): "ready" | "loading" | "failed" {
  const { loaded, error, loadSpendingsFrom } = useData();
  const [load, setLoad] = useState<{ start: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (loaded !== "full") return;
    let active = true;
    void loadSpendingsFrom(start).then((ok) => {
      if (active) setLoad({ start, ok });
    });
    return () => { active = false; };
  }, [loaded, start, loadSpendingsFrom]);
  if (loaded === "full" && load?.start === start) return load.ok ? "ready" : "failed";
  return loaded !== "full" && error ? "failed" : "loading";
}
