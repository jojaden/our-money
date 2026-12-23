"use client";

import { useEffect, useRef } from "react";
import { still } from "./Morph";

/** 폰·태블릿(하단 메뉴가 있는 폭) */
const PHONE = "(max-width: 1023px)";

/**
 * 달력 화면의 두 칸: 달력(첫 화면) ↔ 모아 보기(아래).
 * - `<html data-cal="focus|peek|open">`: 달력만 보일 때 focus — 폰에서는 하단 메뉴가 숨고 일정 추가 버튼이 가운데로 커진다(shell.css).
 *   모아 보기 위쪽이 화면 가운데를 넘으면 open — 메뉴가 원래대로 돌아온다.
 *   focus 에서 접힌 메뉴 동그라미(Shell)를 누르면 peek — 달력은 그대로 두고 메뉴만 open 처럼 돌아온다. 메뉴 밖을 누르거나(날짜·달 넘기기 포함),
 *   포커스가 메뉴 밖으로 나가거나, 메뉴 안에서 Esc 를 누르면 다시 focus. 시간이 지났다고 접지는 않는다.
 * - 달력만 보일 때 위로 끌면 고무줄처럼 버틴다: 손가락의 일부만 따라 올라가고, 놓을 때 충분히 끌었거나 빠르게 튕겼으면
 *   모아 보기로 넘어가고 아니면 제자리로 돌아온다. 끄는 동안은 translate 만 바꾸고 React 상태는 건드리지 않는다.
 */
export function useCalendarStage() {
  const more = useRef<HTMLElement>(null);
  const page = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const el = more.current;
    root.dataset.cal = "focus";
    if (!el) return () => void delete root.dataset.cal;
    const io = new IntersectionObserver(
      ([e]) => {
        root.dataset.cal = e.isIntersecting ? "open" : "focus";
      },
      // 모아 보기 위쪽이 화면 가운데보다 올라오면 "내려 봤다"
      { rootMargin: "0px 0px -50% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      delete root.dataset.cal;
    };
  }, []);

  // 펼친 메뉴(peek) 접기. pointerdown 이 touchstart 보다 먼저라 고무줄 끌기는 focus 에서 시작한다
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

  // 고무줄 끌기 (폰·태블릿, 달력만 보일 때. 세로 굴리기는 CSS touch-action 으로 브라우저가 하지 않는다)
  useEffect(() => {
    const el = page.current;
    const target = more.current;
    if (!el || !target || !matchMedia(PHONE).matches) return;
    const root = document.documentElement;
    let g: { x0: number; y0: number; y: number; t: number; v: number; on: boolean | null } | null = null;
    // 애플 고무줄: 끈 거리 d 가 커질수록 덜 따라온다 (화면 높이에 다가갈 뿐 넘지 않음)
    const band = (d: number) => (1 - 1 / ((d * 0.55) / innerHeight + 1)) * innerHeight;
    const settle = (to: number, done: () => void) => {
      // 이미 그 자리면 transitionend 가 오지 않는다
      if (still() || Math.abs((parseFloat(el.style.translate.split(" ")[1]) || 0) - to) < 0.5) return done();
      el.style.transition = "translate var(--dur-slow) var(--ease-sheet)";
      el.style.translate = `0 ${to}px`;
      const end = () => {
        el.removeEventListener("transitionend", end);
        el.style.transition = "";
        done();
      };
      el.addEventListener("transitionend", end);
    };
    const start = (e: TouchEvent) => {
      g = null;
      if (e.touches.length !== 1 || root.dataset.cal !== "focus" || scrollY > 2 || root.hasAttribute("data-arranging") || document.querySelector(".fab.composing")) return;
      const grid = e.target instanceof Element && e.target.closest(".cal-grid");
      if (grid && grid.scrollTop + grid.clientHeight < grid.scrollHeight - 1) return;
      const t = e.touches[0];
      g = { x0: t.clientX, y0: t.clientY, y: t.clientY, t: e.timeStamp, v: 0, on: null };
    };
    const move = (e: TouchEvent) => {
      if (!g) return;
      const t = e.touches[0];
      const dx = t.clientX - g.x0;
      const dy = t.clientY - g.y0;
      if (g.on === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        // 위로(손가락이 올라가는) 세로 끌기만 받는다. 옆으로는 달 넘기기
        g.on = dy < 0 && -dy > Math.abs(dx);
        if (!g.on) return void (g = null);
      }
      if (e.cancelable) e.preventDefault();
      const dt = e.timeStamp - g.t;
      if (dt > 0) g.v = 0.7 * ((t.clientY - g.y) / dt) + 0.3 * g.v;
      g.y = t.clientY;
      g.t = e.timeStamp;
      el.style.translate = `0 ${-band(Math.max(0, -dy))}px`;
    };
    const end = () => {
      if (!g?.on) return void (g = null);
      const pulled = g.y0 - g.y;
      const fling = g.v < -0.5; // 위로 0.5px/ms 보다 빠르게 튕김
      g = null;
      if (pulled < 140 && !fling) return settle(0, () => void (el.style.translate = ""));
      // 넘어가기: 메뉴를 같은 박자로 돌려 놓고, 모아 보기 위쪽까지 올린 뒤 그 자리를 실제 스크롤로 바꾼다
      const pad = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
      const top = Math.min(target.getBoundingClientRect().top - (parseFloat(el.style.translate.split(" ")[1]) || 0) + scrollY - pad, root.scrollHeight - innerHeight);
      root.dataset.cal = "open";
      settle(-top, () => {
        el.style.translate = "";
        scrollTo({ top, behavior: "instant" });
      });
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
      el.style.translate = "";
    };
  }, []);

  const openMore = () => more.current?.scrollIntoView({ behavior: still() ? "auto" : "smooth", block: "start" });
  return { more, page, openMore };
}
