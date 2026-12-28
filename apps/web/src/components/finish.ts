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

/** 처리한 줄이 빠지며 초점이 사라지면 그 자리의 다음 것으로 넘긴다. 묶음이 비면 맨 위 금액으로 */
function keepFocus(key: string) {
  const row = document.querySelector(`.ck [data-task="${CSS.escape(key)}"]`);
  const section = row?.closest("section");
  if (!row || !section || !row.contains(document.activeElement)) return () => {};
  // 빠지는 중인 줄(Morph 가 잠깐 남기는 inert 사본)은 세지 않는다
  const items = () => [...section.querySelectorAll<HTMLElement>("[data-task]")].filter((el) => !el.closest("[inert]"));
  const at = items().indexOf(row as HTMLElement);
  return () => requestAnimationFrame(() => {
    if (document.activeElement && document.activeElement !== document.body) return;
    const left = section.isConnected ? items() : [];
    const next = (left[at] ?? left.at(-1))?.querySelector<HTMLElement>(".ck-send, .ck-ask .btn:last-child, .check");
    (next ?? document.getElementById("ck-hero-h"))?.focus({ preventScroll: true });
  });
}

/** 체크 화면에서 하나를 끝내고 무엇을 끝냈는지와 되돌리기를 알린다. 저장이 거절되면 false (이유는 저장소가 알린다) */
export function useFinish() {
  const { data, today, upsert, remove, toast } = useData();
  /** last: 이것을 끝내면 무엇이 다 끝나는지 — 내 것이면 한마디 덧붙이고, 전부면 축하 화면이 대신 알린다 */
  return async (task: Task, last?: "mine" | "all"): Promise<boolean> => {
    const before = data.checks.find((c) => c.id === task.key.replace(/:more$/, ""));
    const refocus = keepFocus(task.key);
    holdSecondTap();
    if (!(await task.toggle())) return false;
    // task.toggle 은 끝내기 전 상태를 쥐고 있어 다시 부르면 또 끝낸다 — 되돌리기는 기록을 직접 물린다
    refocus();
    if (last === "all") return true;
    toast(`${doneText(task, data, today)}${last === "mine" ? " · 내가 보낼 돈은 다 보냈어요" : ""}`, () => {
      if (task.item) void upsert("month_items", [task.item]);
      else if (isMore(task) && before) void upsert("checks", [before]);
      else void remove("checks", [task.key]);
    });
    return true;
  };
}
