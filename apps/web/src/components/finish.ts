"use client";

import { doneText, isMore } from "@/lib/check";
import { useData } from "@/lib/store";
import type { Task } from "@/lib/tasks";

/** 확인 버튼 뒤에 이만큼은 본문과 토스트의 누름을 받지 않는다 (ms) */
const CONFIRM_GAP = 600;

/** 확인하면 다음 줄·지난달 마감 안내·토스트의 되돌리기가 누른 자리에 바로 온다 — 두 번 누른 둘째가 그것을 누르지 않게 */
export function holdSecondTap() {
  const hold = (event: MouseEvent) => {
    if (!(event.target as Element).closest(".canvas, .toasts")) return;
    event.preventDefault();
    event.stopPropagation();
  };
  document.addEventListener("click", hold, true);
  window.setTimeout(() => document.removeEventListener("click", hold, true), CONFIRM_GAP);
}

/** 체크 화면에서 하나를 끝내고 무엇을 끝냈는지와 되돌리기를 알린다. 저장이 거절되면 false (이유는 저장소가 알린다) */
export function useFinish() {
  const { data, today, upsert, remove, toast } = useData();
  return async (task: Task): Promise<boolean> => {
    const before = data.checks.find((c) => c.id === task.key.replace(/:more$/, ""));
    holdSecondTap();
    if (!(await task.toggle())) return false;
    // task.toggle 은 끝내기 전 상태를 쥐고 있어 다시 부르면 또 끝낸다 — 되돌리기는 기록을 직접 물린다
    toast(doneText(task, data, today), () => {
      if (task.item) void upsert("month_items", [task.item]);
      else if (isMore(task) && before) void upsert("checks", [before]);
      else void remove("checks", [task.key]);
    });
    return true;
  };
}
