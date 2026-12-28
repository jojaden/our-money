"use client";

import { useMemo } from "react";
import { useData } from "@/lib/store";
import { buildTasks, type PaydayGroup, type Task } from "@/lib/tasks";

export * from "@/lib/tasks";

export function useTasks(month: string): {
  tasks: Task[];
  transfers: Task[];
  pays: Task[];
  /** 저절로 나가는 고정비 (체크 화면에는 없다) */
  fixed: Task[];
  bills: Task[];
  settle: Task | null;
  /** 두 사람의 월급날과 그날 옮길 돈 — 이번 달에 먼저 오는 월급날부터 */
  paydays: PaydayGroup[];
  started: boolean;
} {
  const { data, today, toggleCheck, togglePaid } = useData();
  return useMemo(() => buildTasks(data, month, today, toggleCheck, togglePaid), [data, month, today, toggleCheck, togglePaid]);
}
