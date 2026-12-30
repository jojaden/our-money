"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useData } from "@/lib/store";
import { weddingShown } from "@/lib/wedding";
import { showWedding, useWeddingView } from "@/lib/weddingView";
import { dayText } from "./parts";
import { HeadAction, MonthHeader } from "@/components/MonthHeader";
import { still, tokens } from "@/components/Morph";

const VIEWS = [
  { wedding: false, label: "한 달 살림" },
  { wedding: true, label: "결혼 준비" },
];

/** 플랜·체크 위의 전환 — 결혼 준비를 켰을 때만 있다. 꺼져 있으면 지금까지의 화면 그대로 */
export function WeddingViews({ name, household, wedding }: { name: string; household: ReactNode; wedding: ReactNode }) {
  const { data } = useData();
  const picked = useWeddingView();
  if (!weddingShown(data.settings))
    return (
      <>
        <MonthHeader name={name} />
        {household}
      </>
    );
  return (
    <>
      {picked ? <WeddingHeader name={name} /> : <MonthHeader name={name} />}
      <div className="view-switch" role="group" aria-label="보기">
        <span className="pill-bg" aria-hidden="true" style={{ transform: `translateX(${picked ? 100 : 0}%)` }} />
        {VIEWS.map((v) => (
          <button key={v.label} type="button" aria-pressed={picked === v.wedding} onClick={() => showWedding(v.wedding)}>
            {v.label}
          </button>
        ))}
      </div>
      <Swap wedding={picked}>{picked ? wedding : household}</Swap>
    </>
  );
}

/** 바뀐 내용이 짧게 들어온다. 도는 중에 다시 누르면 지금 보이는 자리와 진하기에서 이어 간다 */
function Swap({ wedding, children }: { wedding: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef(wedding);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || shown.current === wedding) return;
    shown.current = wedding;
    const running = el.getAnimations();
    const css = getComputedStyle(el);
    const t = tokens();
    const from = running.length ? { transform: css.transform, opacity: css.opacity } : { transform: still() ? "none" : `translateX(${wedding ? t.slide : -t.slide}px)`, opacity: "0" };
    running.forEach((a) => a.cancel());
    el.animate([from, { transform: "none", opacity: 1 }], { duration: still() ? t.press : t.swap, easing: t.out });
  }, [wedding]);
  return (
    <div ref={box} className="view-body">
      {children}
    </div>
  );
}

function WeddingHeader({ name }: { name: string }) {
  const { data, today } = useData();
  const date = data.settings.wedding_date;
  const left = date ? Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000) : null;
  return (
    // data-month-head 가 없어 좌우로 밀어도 달이 넘어가지 않는다 (Shell PageMotion)
    <header className="page-head wd-head">
      <div style={{ minWidth: 0 }}>
        <h1 className="sr-only">결혼 준비 {name}</h1>
        <p className="sub">
          {date && left !== null ? `${dayText(date, today)} 결혼식${left > 0 ? ` · ${left}일 남음` : left === 0 ? " · 오늘" : ""}` : "설정에서 결혼식 날을 정하면 남은 날이 보여요"}
        </p>
      </div>
      <HeadAction />
    </header>
  );
}
