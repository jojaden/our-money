"use client";

import { Component, useEffect, type ReactNode, type RefObject } from "react";
import { showWeek } from "@/lib/calendarView";
import { cssTimeMs, dragAxis, fromEdge } from "@/lib/motion";
import { still } from "./Morph";

const PHONE = "(max-width: 1023px)";

/** 월 격자는 줄이 상자가 아니라(display: contents) 고른 주의 칸과 그 줄에 걸친 막대를 모아 움직인다 */
function parts(grid: HTMLElement) {
  const days = [...grid.querySelectorAll<HTMLElement>(".cal-day")];
  const row = Math.floor(days.findIndex((d) => d.classList.contains("picked")) / 7) + 1;
  const all = [...days, ...grid.querySelectorAll<HTMLElement>(".cal-line, .cal-thread")];
  const inRow = (el: HTMLElement) => parseInt(el.style.gridRowStart) === row;
  return { week: all.filter(inRow), rest: all.filter((el) => !inRow(el)) };
}

interface Before {
  top: number;
  scroll: number;
  focused: boolean;
  ghost: HTMLElement | null;
}

/**
 * 월간·주간을 담는 칸. 바뀔 때 고른 주는 있던 자리에서 새 자리로 옮겨 가고, 나머지 주는 서서히 사라지거나 나타난다 (transform·opacity 만).
 * 클래스인 까닭: 바뀌기 직전의 자리는 getSnapshotBeforeUpdate 로만 확실히 읽는다. popstate 에서 읽으면 다른 리스너가 먼저 화면을 바꾼 뒤일 수 있다.
 */
export class CalendarViews extends Component<{ week: boolean; box: RefObject<HTMLDivElement | null>; children: ReactNode }, object, Before | null> {
  clear = () => {};

  getSnapshotBeforeUpdate(prev: { week: boolean }): Before | null {
    const box = this.props.box.current;
    const grid = box?.querySelector<HTMLElement>(".cal-grid");
    if (prev.week === this.props.week || !grid) return null;
    const { week, rest } = parts(grid);
    const before: Before = { top: week[0].getBoundingClientRect().top, scroll: grid.scrollTop, focused: Boolean(document.activeElement?.closest(".cal-day")), ghost: null };
    const stage = box!.querySelector<HTMLElement>(".cal-stage:not(.cal-ghost)");
    if (!stage || still()) return before;
    // 사라질 월간은 복사본을 남겨 옅어지게 한다. 끌던 중이면 옅어진 데서 이어 간다
    const ghost = stage.cloneNode(true) as HTMLElement;
    const twin = parts(ghost.querySelector<HTMLElement>(".cal-grid")!);
    ghost.style.opacity = rest[0].style.opacity || "1";
    for (const el of twin.rest) el.style.opacity = "";
    for (const el of twin.week) el.style.visibility = "hidden";
    ghost.querySelectorAll("[data-month-slide]").forEach((el) => el.removeAttribute("data-month-slide"));
    ghost.classList.add("cal-ghost");
    ghost.inert = true;
    return { ...before, ghost };
  }

  componentDidUpdate(_: unknown, __: unknown, was: Before | null) {
    if (!was) return;
    this.clear();
    const box = this.props.box.current!;
    const grid = box.querySelector<HTMLElement>(".cal-grid")!;
    if (was.focused) grid.querySelector<HTMLElement>(".cal-day.picked")?.focus({ preventScroll: true });
    if (still()) return;
    const css = getComputedStyle(document.documentElement);
    const move = { duration: cssTimeMs(css.getPropertyValue("--dur-slow"), 360), easing: css.getPropertyValue("--ease-sheet").trim() || "ease-out" };
    const fade = { duration: cssTimeMs(css.getPropertyValue("--dur-base"), 260), easing: "ease-out" };
    const { week: line, rest } = parts(grid);
    const from = `translateY(${was.top - line[0].getBoundingClientRect().top}px)`;
    // 주간 본문은 월간이 다 옅어진 뒤에 떠오른다 — 같은 자리에서 글자가 겹치지 않게
    const others = this.props.week ? box.querySelectorAll<HTMLElement>(".cal-weekly-head, .cal-detail, .cal-later") : [...rest, ...box.querySelectorAll<HTMLElement>(".cal-summary, .cal-week")];
    const running = [
      ...(this.props.week ? [grid] : line).map((el) => el.animate([{ transform: from }, { transform: "none" }], move)),
      ...[...others].map((el) => el.animate([{ opacity: 0 }, { opacity: 1 }], this.props.week ? { ...fade, delay: fade.duration / 2, fill: "backwards" } : fade)),
    ];
    const { ghost } = was;
    if (ghost) {
      box.append(ghost);
      ghost.querySelector(".cal-grid")!.scrollTop = was.scroll;
      const out = ghost.animate([{ opacity: ghost.style.opacity }, { opacity: 0 }], { ...fade, duration: fade.duration / 2, fill: "forwards" });
      out.onfinish = () => ghost.remove();
      running.push(out);
    }
    this.clear = () => {
      running.forEach((a) => a.cancel());
      ghost?.remove();
    };
  }

  componentWillUnmount() {
    this.clear();
  }

  render() {
    return <div className="cal-view" ref={this.props.box}>{this.props.children}</div>;
  }
}

/** 이만큼(px) 끌었거나 이보다 빠르게(px/ms) 튕기면 넘어간다 */
const PULL = 72;
const FLING = 0.5;

/**
 * 세로로 밀어 보기 바꾸기 — 월간 격자는 위로(주간), 주간 띠는 아래로(월간).
 * 격자가 안에서 굴러가거나 화면이 굴러가 있으면 그 스크롤이 먼저다. 옆으로 밀기는 Shell 의 PageMotion 이 받고, 둘은 같은 dragAxis 로 갈린다.
 */
export function useViewDrag(view: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const box = view.current;
    if (!box) return;
    let g: { x: number; y: number; at: number; t: number; v: number; dir: 1 | -1; on: boolean; grid: HTMLElement; pieces: ReturnType<typeof parts> } | null = null;
    // 애플 고무줄: 끈 거리가 커질수록 덜 따라온다
    const band = (d: number) => (1 - 1 / ((d * 0.55) / innerHeight + 1)) * innerHeight;
    const paint = (dy: number, transition: string) => {
      if (!g || still()) return;
      const move = dy ? `translateY(${g.dir * band(Math.abs(dy))}px)` : "";
      if (g.dir === 1) Object.assign(g.grid.style, { transform: move, transition });
      else {
        for (const el of g.pieces.week) Object.assign(el.style, { transform: move, transition });
        for (const el of g.pieces.rest) Object.assign(el.style, { opacity: dy ? String(Math.max(0.2, 1 - Math.abs(dy) / 240)) : "", transition });
      }
    };
    const drop = () => {
      g = null;
      box.removeEventListener("touchmove", move);
    };
    const stop = () => {
      if (g?.on) paint(0, "transform var(--dur-slow) var(--ease-sheet), opacity var(--dur-base) ease");
      drop();
    };
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) return stop();
      drop();
      const grid = e.target instanceof Element ? e.target.closest<HTMLElement>(".cal-grid") : null;
      if (!grid || !matchMedia(PHONE).matches || document.documentElement.hasAttribute("data-arranging") || document.querySelector(".fab.composing")) return;
      const strip = Boolean(grid.closest(".strip"));
      if (scrollY > 1) return;
      if (!strip && (grid.scrollHeight > grid.clientHeight + 1 || document.documentElement.scrollHeight > innerHeight + 1)) return;
      const t = e.touches[0];
      if (fromEdge(t.clientX)) return;
      // 끌기를 받은 동안에만 붙인다. 기본 동작을 막을 수 있는 처리기가 늘 있으면 하루 내역을 굴릴 때도 브라우저가 메인 스레드를 기다린다
      box.addEventListener("touchmove", move, { passive: false });
      g = { x: t.clientX, y: t.clientY, at: t.clientY, t: e.timeStamp, v: 0, dir: strip ? 1 : -1, on: false, grid, pieces: parts(grid) };
    };
    const move = (e: TouchEvent) => {
      if (!g) return;
      const t = e.touches[0];
      const dy = t.clientY - g.y;
      if (!g.on) {
        const axis = dragAxis(t.clientX - g.x, dy);
        if (!axis) return;
        if (axis === "x" || dy * g.dir < 0) return drop();
        g.on = true;
      }
      if (e.cancelable) e.preventDefault();
      const dt = e.timeStamp - g.t;
      if (dt > 0) g.v = 0.7 * ((t.clientY - g.at) / dt) + 0.3 * g.v;
      g.at = t.clientY;
      g.t = e.timeStamp;
      paint(dy * g.dir > 0 ? dy : 0, "none");
    };
    const end = (e: TouchEvent) => {
      if (!g?.on) return drop();
      // 멈췄다가 놓은 것은 튕긴 것이 아니다
      if (e.timeStamp - g.t > 100) g.v = 0;
      const pulled = (g.at - g.y) * g.dir;
      if (pulled < PULL && !(pulled > 0 && g.v * g.dir > FLING)) return stop();
      const week = g.dir === -1;
      drop();
      showWeek(week);
    };
    box.addEventListener("touchstart", start, { passive: true });
    box.addEventListener("touchend", end);
    // 끊긴 끌기는 놓은 것이 아니다 — 거리와 속도에 상관없이 제자리로
    box.addEventListener("touchcancel", stop);
    return () => {
      box.removeEventListener("touchstart", start);
      box.removeEventListener("touchmove", move);
      box.removeEventListener("touchend", end);
      box.removeEventListener("touchcancel", stop);
    };
  }, [view]);
}
