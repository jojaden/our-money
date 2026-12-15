"use client";

import { useEffect, useRef, useState } from "react";
import type { CatVisual } from "@/lib/categories";
import { CatGlyph } from "./CatGlyphs";
import { num } from "@/lib/format";

export function Money({ value, className = "", sign = false, animate = false }: { value: number | null | undefined; className?: string; sign?: boolean; animate?: boolean }) {
  const shown = useRolling(value ?? 0, animate);
  if (value === null || value === undefined) return <span className={`money dash ${className}`}>–</span>;
  const v = animate ? shown : value;
  const s = sign && v > 0 ? "+" : v < 0 ? "−" : "";
  // 쉼표 뒤 <wbr>은 .money 의 nowrap 이 풀린 자리(큰 글자 목록 줄 등)에서만 줄바꿈 자리가 된다. 단위는 마지막 묶음에 붙인다
  const groups = num(Math.abs(v)).split(",");
  groups[0] = s + groups[0];
  const last = groups.pop();
  return (
    <span className={`money ${className}`} aria-label={animate ? `${num(value)}원` : undefined}>
      {/* 쉼표를 묶음 글과 한 텍스트 노드로 둔다 — 따로 두면 글자 배치가 0.016px 밀려 화면이 바뀐다 */}
      {groups.map((g, i) => [`${g},`, <wbr key={i} />])}
      <span className="nb">
        {last}
        <span className="unit">원</span>
      </span>
    </span>
  );
}

/** 숫자가 바뀌면 이전 값에서 새 값으로 굴러가듯 바뀐다 (애플식 감속). 처음 그릴 때는 바로 보여준다. */
export function useRolling(target: number, enabled = true, duration = 720): number {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  const raf = useRef<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const start = from.current;
    if (start === target) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      from.current = target;
      setShown(target);
      return;
    }
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / duration);
      const e = 1 - Math.pow(1 - p, 4);
      const v = Math.round(start + (target - start) * e);
      from.current = v;
      setShown(v);
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [target, enabled, duration]);
  return enabled ? shown : target;
}

export function CategoryIcon({ visual, size = "" }: { visual: CatVisual; size?: "" | "sm" }) {
  // 바탕은 그 색을 옅게 푼 원(.cat, 다크는 well). bg 를 주면 그 색으로 꽉 채운 원
  return (
    <span className={`cat ${size}`} style={{ color: visual.ink, ...(visual.bg ? { background: visual.bg } : {}) }} aria-hidden="true">
      <CatGlyph icon={visual.icon} />
    </span>
  );
}

/** 브랜드 마크: 두 사람의 원이 겹치는 부분이 '공동' */
/**
 * 브랜드 마크 — 앱 아이콘과 같은 그림 (두 이름의 '현'인 ㅎ, 흰 지붕 아래 금빛 동전).
 * 그림은 scripts/icons.mjs 가 public/mark.png 로 만든다.
 */
export function Mark({ size = 28 }: { size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="mark" src="/mark.png" width={size} height={size} alt="" aria-hidden="true" />;
}

/**
 * 빈 화면·불러오기 실패 (docs/design-system/components/EmptyState).
 * 무엇이 비었는지(제목) + 왜·무엇이 모이는지(설명) + 다음 행동 하나(버튼). 할 일이 없는 "끝났어요"류는 쓰지 않고 한 줄 .empty 그대로.
 * 불러오기 실패는 error — 남아 있는 알림이라 role="alert" 이고 버튼은 "다시 시도".
 */
/**
 * 라디오 묶음 키보드(APG): 묶음은 Tab 한 번(고른 보기, 없으면 첫 보기 — radioTab), 안에서는 ←→↑↓·Home·End 로 옮기며 고른다(radioKeys).
 * 묶음 div 에 onKeyDown={radioKeys}, 보기마다 tabIndex={radioTab(고름, 순번, 고른 것이 있나)}.
 */
const RADIO_STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
export function radioKeys(e: React.KeyboardEvent<HTMLElement>) {
  const step = RADIO_STEP[e.key];
  if (!step && e.key !== "Home" && e.key !== "End") return;
  const list = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)')];
  const i = list.indexOf(document.activeElement as HTMLButtonElement);
  if (i < 0) return;
  e.preventDefault();
  const next = list[e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : (i + step + list.length) % list.length];
  next.focus();
  next.click();
}
export const radioTab = (on: boolean, i: number, any: boolean) => (on || (!any && i === 0) ? 0 : -1);

/** 같은 자료를 다른 범위로 보는 글자 탭 — 고른 칸만 옅은 인디고 알약 (docs/design-system/components/TextTabs) */
export function TextTabs<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="text-tabs" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chips<T extends string>({ value, options, onChange, label }: { value: T | null; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="chips" role="radiogroup" aria-label={label} onKeyDown={radioKeys}>
      {options.map((o, i) => (
        <button key={o.value} type="button" className="chip" role="radio" aria-checked={value === o.value} tabIndex={radioTab(value === o.value, i, options.some((x) => x.value === value))} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
