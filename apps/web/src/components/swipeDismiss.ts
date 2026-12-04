"use client";

import { useRef, type PointerEvent, type RefObject } from "react";
import { tokens, still } from "./Morph";

/** 이 비율 이상 밀거나(카드 폭 기준) */
const DISTANCE = 0.35;
/** 이 속도(px/ms) 이상으로 튕기면 놓은 자리와 상관없이 닫는다 — 손가락 떨림으로 닫히지 않게 최소 거리를 함께 본다 */
const FLICK = 0.5;
const FLICK_MIN = 40;
/** 방향을 정하기 전 무시하는 움직임(px) */
const SLOP = 8;
/** 속도를 재는 마지막 구간(ms) */
const WINDOW = 100;
/** 날아가며 높이를 접는 시간(ms) */
const OUT_MS = 180;

type Gesture = { id: number; x: number; y: number; lock: "x" | "y" | null; dx: number; w: number; pts: { t: number; x: number }[] };

/**
 * 카드를 옆으로 밀어서 닫는 제스처 (알림 카드 등) — 터치·펜만, 마우스는 닫기 버튼으로.
 * - 세로 스크롤은 브라우저에 맡긴다: 카드 상자에 touch-action: pan-y 를 주고, 처음 8px 넘게 움직인 방향이 가로일 때만 끌기로 잡는다(방향 잠금).
 * - 끄는 동안은 transform·opacity 만 바꾼다(will-change 는 끄는 동안만). 카드 폭의 35% 넘게 밀거나 0.5px/ms 로 튕기면 날아가며 사라지고, 아니면 제자리로 돌아온다.
 * - 사라질 때 높이·아래 간격을 접어 아래 카드가 부드럽게 올라온다. 움직임 줄이기면 바로 지운다.
 * - 끈 뒤에 이어지는 click 은 삼켜서 링크가 열리지 않게 한다. 달 넘기기(Shell)는 [data-no-swipe] 로 뺀다.
 * dismiss() 는 닫기 버튼 같은 다른 길에서도 같은 움직임으로 지울 때 쓴다.
 */
export function useSwipeDismiss<T extends HTMLElement>(onDismiss: () => void) {
  const ref = useRef<T>(null) as RefObject<T>;
  const g = useRef<Gesture | null>(null);
  const dragged = useRef(false);
  const leaving = useRef(false);

  const set = (transform: string, opacity: string, transition: string) => {
    const el = ref.current;
    if (el) Object.assign(el.style, { transform, opacity, transition });
  };
  const reset = () => {
    const el = ref.current;
    if (el) Object.assign(el.style, { transform: "", opacity: "", transition: "", willChange: "" });
  };

  /** 옆으로 날리며 높이를 접고, 끝나면 onDismiss — dir: -1 왼쪽, 1 오른쪽 */
  const dismiss = (dir: -1 | 1 = 1) => {
    const el = ref.current;
    if (!el || leaving.current) return;
    leaving.current = true;
    if (still()) {
      onDismiss();
      return;
    }
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const css = getComputedStyle(el);
    const gap = parseFloat(css.marginBottom) || 0;
    const from = el.style.transform || "translateX(0px)";
    const opacity = el.style.opacity || "1";
    el.style.willChange = "transform, opacity, height";
    el.style.overflow = "hidden";
    el.style.pointerEvents = "none";
    const t = tokens();
    const out = el.animate(
      [
        { transform: from, opacity },
        { transform: `translateX(${dir * (w + 24)}px)`, opacity: 0 },
      ],
      { duration: OUT_MS, easing: t.out, fill: "forwards" },
    );
    // 날아가는 동안 높이와 아래 간격을 같이 접는다 (아래 카드가 올라오는 몫)
    el.animate(
      [
        { height: `${h}px`, marginBottom: `${gap}px` },
        { height: "0px", marginBottom: "0px" },
      ],
      { duration: OUT_MS, easing: t.out, fill: "forwards" },
    );
    out.onfinish = onDismiss;
  };

  const down = (e: PointerEvent) => {
    if (e.pointerType === "mouse" || g.current || leaving.current) return;
    g.current = { id: e.pointerId, x: e.clientX, y: e.clientY, lock: null, dx: 0, w: ref.current?.offsetWidth || 360, pts: [{ t: performance.now(), x: e.clientX }] };
    dragged.current = false;
  };

  const move = (e: PointerEvent) => {
    const s = g.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!s.lock) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      // 세로가 더 크면 이 손가락은 스크롤 몫 — 끝까지 건드리지 않는다
      s.lock = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (s.lock === "x") {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragged.current = true;
        const el = ref.current;
        if (el) el.style.willChange = "transform, opacity";
      }
    }
    if (s.lock !== "x") return;
    s.dx = dx;
    const now = performance.now();
    s.pts.push({ t: now, x: e.clientX });
    while (s.pts.length > 2 && now - s.pts[0].t > WINDOW) s.pts.shift();
    set(`translateX(${dx}px)`, String(1 - 0.6 * Math.min(1, Math.abs(dx) / s.w)), "none");
  };

  const up = (e: PointerEvent) => {
    const s = g.current;
    if (!s || s.id !== e.pointerId) return;
    g.current = null;
    if (s.lock !== "x") return;
    const first = s.pts[0];
    const last = s.pts[s.pts.length - 1];
    const v = last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
    const far = Math.abs(s.dx) >= s.w * DISTANCE;
    const flick = Math.abs(v) >= FLICK && Math.abs(s.dx) >= FLICK_MIN && Math.sign(v) === Math.sign(s.dx);
    if (far || flick) {
      dismiss(s.dx < 0 ? -1 : 1);
    } else if (still()) {
      reset();
    } else {
      // 제자리로 — 끝나면 인라인 값을 치워 CSS 눌림 효과가 다시 먹게 한다
      const el = ref.current;
      if (!el) return;
      set("translateX(0)", "1", `transform ${tokens().move}ms ${tokens().drawer}, opacity ${tokens().swap}ms ease`);
      window.setTimeout(reset, tokens().move);
    }
  };

  const cancel = (e: PointerEvent) => {
    const s = g.current;
    if (!s || s.id !== e.pointerId) return;
    g.current = null;
    if (s.lock === "x") reset();
  };

  return [
    ref,
    dismiss,
    {
      onPointerDown: down,
      onPointerMove: move,
      onPointerUp: up,
      onPointerCancel: cancel,
      // 끈 손가락을 뗄 때 이어지는 click 은 링크·버튼이 받지 않게
      onClickCapture: (e: React.MouseEvent) => {
        if (!dragged.current) return;
        dragged.current = false;
        e.preventDefault();
        e.stopPropagation();
      },
    },
  ] as const;
}
