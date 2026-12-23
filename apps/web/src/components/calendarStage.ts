"use client";

import { useEffect, useLayoutEffect } from "react";

/**
 * 월간 달력의 하단 메뉴 상태 `<html data-cal="focus|peek">`. 주간 보기에는 두지 않는다 — 메뉴와 추가 버튼이 다른 화면과 같다.
 * - focus: 폰에서 메뉴가 숨고 일정 추가 버튼이 가운데로 커진다(shell.css).
 * - peek: 접힌 메뉴 동그라미(Shell)를 눌러 메뉴만 펼친 모습. 메뉴 밖을 누르거나(날짜·달 넘기기 포함), 포커스가 메뉴 밖으로 나가거나,
 *   메뉴 안에서 Esc 를 누르면 다시 focus. 시간이 지났다고 접지는 않는다.
 */
export function useCalendarStage(month: boolean) {
  useEffect(() => {
    if (!month) return;
    const root = document.documentElement;
    root.dataset.cal = "focus";
    return () => void delete root.dataset.cal;
  }, [month]);

  // 큰 글자면 위쪽 막대가 두 줄이 된다. 달력이 남는 높이를 꽉 채우려면 실제 높이를 알아야 한다
  useLayoutEffect(() => {
    const bar = document.querySelector<HTMLElement>(".topbar");
    if (!month || !bar) return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty("--cal-bar-h", `${bar.offsetHeight}px`));
    ro.observe(bar);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--cal-bar-h");
    };
  }, [month]);

  // 펼친 메뉴(peek) 접기
  useEffect(() => {
    const root = document.documentElement;
    const nav = document.querySelector<HTMLElement>(".navbar");
    const inNav = (t: EventTarget | null) => t instanceof Node && Boolean(nav?.contains(t));
    const collapse = () => {
      if (root.dataset.cal === "peek") root.dataset.cal = "focus";
    };
    const down = (e: PointerEvent) => {
      if (!inNav(e.target)) collapse();
    };
    // 메뉴 밖으로 포커스가 들어가면 접는다. 메뉴의 focusout 은 쓰지 않는다 — WebKit 은 링크를 눌러도 포커스를 주지 않아
    // relatedTarget 이 비고, 그러면 탭을 누르는 순간 접혀 이동이 안 된다
    const into = (e: FocusEvent) => {
      if (!inNav(e.target)) collapse();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || root.dataset.cal !== "peek" || !inNav(document.activeElement)) return;
      collapse();
      nav?.querySelector<HTMLElement>(".nav-peek")?.focus();
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key);
    document.addEventListener("focusin", into);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key);
      document.removeEventListener("focusin", into);
    };
  }, []);
}
