"use client";

import { createContext, useContext } from "react";
import { useData } from "@/lib/store";

/** 넓은 화면에서 플랜의 시트들이 열릴 오른쪽 자리. 좁은 화면에서는 null 이라 전체 화면으로 열린다 */
export const PlanPane = createContext<HTMLElement | null>(null);

/** Sheet 에 펼쳐 넣는다 */
export function usePlanPane() {
  const host = useContext(PlanPane);
  const { toast } = useData();
  return { host, onBlocked: () => toast("적던 내용이 있어요 · 저장하거나 닫은 뒤에 눌러 주세요", undefined, { key: "pane-blocked" }) };
}
