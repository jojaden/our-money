"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Spending } from "@/lib/types";
import { periodOf, sum } from "@/lib/calc";
import { monthDay, monthLabel, monthName, num, parseYmd, ymd } from "@/lib/format";
import { useRolling } from "./ui";
import { Morph } from "./Morph";
import { BreakableAmount } from "./ds/BreakableAmount";

const VW = 340;
const VH = 160;
const PAD = { l: 3, r: 3, t: 12, b: 24 };
const PW = VW - PAD.l - PAD.r;
const PH = VH - PAD.t - PAD.b;

/** 가계부 기간의 날짜들 (시작일부터 마지막 날까지) */
function daysOf(month: string, cycleStart: number): string[] {
  const p = periodOf(month, cycleStart);
  const out: string[] = [];
  for (let d = parseYmd(p.start); ymd(d) <= p.last; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) out.push(ymd(d));
  return out;
}

/** 날짜별 누적 합계 (날짜 순서대로) */
function cumulative(days: string[], rows: Pick<Spending, "date" | "amount">[]): number[] {
  const byDay = new Map<string, number>();
  for (const r of rows) byDay.set(r.date, (byDay.get(r.date) ?? 0) + r.amount);
  let acc = 0;
  return days.map((d) => (acc += byDay.get(d) ?? 0));
}

/** 범례의 선 조각 — 그래프와 같은 선 모양(이번 달 실선, 지난달 점선)이라 색을 구분하지 못해도 읽힌다 */
const LegendLine = () => (
  <svg viewBox="0 0 18 4" width="18" height="4">
    <line x1="2" y1="2" x2="16" y2="2" />
  </svg>
);

const md = (d: string) => `${Number(d.slice(5, 7))}.${d.slice(8)}`;

/**
 * 가계부 머리 — 이번 달에 쓴 돈과 누적 그래프.
 * 누르거나 끌면 그날의 두 달 누적이 말풍선으로 뜨고, 손을 떼면 그날이 골라진다. 세로로 넘기면(pointercancel) 고르지 않는다.
 * 고른 날이 있으면 맨 위 금액이 그날까지 쓴 돈으로 바뀐다. daily 는 하루별로 볼 때 그래프 자리에 그린다.
 */
export function SpendCurve({
  month,
  prevMonth,
  cycleStart,
  today,
  rows,
  prevRows,
  compare,
  startDaily,
  picked,
  onPick,
  daily,
}: {
  month: string;
  prevMonth: string;
  cycleStart: number;
  today: string;
  rows: Pick<Spending, "date" | "amount">[];
  prevRows: Pick<Spending, "date" | "amount">[];
  /** 지난달 기록을 다 불러왔는지 */
  compare: "ready" | "loading" | "failed";
  startDaily: boolean;
  picked: string | null;
  onPick: (day: string | null) => void;
  daily: React.ReactNode;
}) {
  const days = daysOf(month, cycleStart);
  const prevDays = daysOf(prevMonth, cycleStart);
  const n = days.length;
  // 오늘이 기간 안이면 오늘까지, 지난 달이면 끝까지, 다가올 달이면 아직 없음
  const upto = today < days[0] ? -1 : today > days[n - 1] ? n - 1 : days.indexOf(today);
  const live = today >= days[0] && today <= days[n - 1];
  const now = cumulative(days, rows).slice(0, upto + 1);
  const then = cumulative(prevDays, prevRows).slice(0, n);
  const yMax = Math.max(1, ...now, ...then);
  const x = (i: number) => PAD.l + (n > 1 ? (i / (n - 1)) * PW : PW / 2);
  const y = (v: number) => PAD.t + PH - (v / yMax) * PH;
  // 양 끝 날짜 글자와 겹치지 않는 자리에만 가운데 글자를 둔다
  const axisAt = (i: number) => x(i) > 52 && x(i) < VW - 52;
  const line = (vs: number[]) => vs.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const area = now.length ? `${line(now)} L${x(now.length - 1).toFixed(1)} ${y(0)} L${x(0)} ${y(0)} Z` : "";

  // 할부처럼 날짜가 오늘보다 뒤인 몫도 이번 달에 쓴 돈이다 — 아래 분류 줄의 합과 같다
  const spent = sum(rows, (r) => r.amount);
  const spentAt = now.at(-1) ?? 0;
  const at = Math.max(0, upto);
  const prevAt = then[Math.min(at, then.length - 1)] ?? 0;
  const diff = spentAt - prevAt;
  const pickedAt = picked === null ? -1 : days.indexOf(picked);

  const [view, setView] = useState<"sum" | "daily">(startDaily ? "daily" : "sum");
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const tipEl = useRef<HTMLDivElement>(null);
  // 말풍선이 그래프 폭에서 차지하는 몫 — 글자를 키우면 넓어지므로 떠 있는 말풍선에서 다시 잰다
  const [tipShare, setTipShare] = useState(0.42);
  const dayAt = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * VW;
    return Math.min(Math.max(0, upto), Math.max(0, Math.round(((vx - PAD.l) / PW) * (n - 1))));
  };
  const pick = (e: React.PointerEvent) => {
    if (!svg.current || upto < 0) return;
    const shown = tipEl.current?.offsetWidth;
    const box = plot.current?.clientWidth;
    if (shown && box) setTipShare(Math.min(1, shown / box));
    setHover(dayAt(e));
  };
  // 손을 떼면 말풍선·기준선이 그 자리에서 흐려지며 사라진다 — 사라지는 동안 마지막 날을 붙들어 둔다
  const [held, setHeld] = useState<number | null>(null);
  if (hover !== null && hover !== held) setHeld(hover);
  const h = hover ?? held;
  const leaving = hover === null && held !== null;
  // 말풍선 자리: 고른 날 선의 왼쪽·오른쪽 × 그래프 안 위·아래 넷 중 두 선을 가장 덜 가리는 곳.
  // 오늘 점(이번 달 끝)은 되도록 가리지 않는다. 같으면 위, 그다음 가운데 쪽
  const tip = (() => {
    if (h === null) return null;
    const span = Math.round((n - 1) * tipShare); // 말풍선 너비만큼의 날짜
    const H = 0.45; // 말풍선 높이 (그래프 높이에 대한 몫)
    const last = now.length - 1;
    let best: { left: boolean; top: boolean; score: number } | null = null;
    for (const left of [x(h) > PAD.l + PW / 2, x(h) <= PAD.l + PW / 2]) {
      const from = left ? h - span : h + 1;
      const to = left ? h - 1 : h + span;
      if (from < 0 || to > n - 1) continue; // 그래프 밖으로 나가는 쪽
      for (const top of [true, false]) {
        let score = 0;
        for (let i = from; i <= to; i++) {
          for (const v of [now[i], then[i]]) {
            if (v === undefined) continue;
            const f = v / yMax;
            if (top ? f > 1 - H : f < H) score += i === last && v === now[i] ? 50 : 1;
          }
        }
        if (!best || score < best.score) best = { left, top, score };
      }
    }
    return best ?? { left: x(h) > PAD.l + PW / 2, top: true };
  })();
  // 고른 쪽에 다 들어가지 않으면(큰 글자·긴 금액) 그래프 안으로 밀어 넣는다
  useLayoutEffect(() => {
    const el = tipEl.current;
    const box = plot.current;
    if (!el || !box || h === null || !tip) return;
    // offsetWidth 는 정수로 반올림돼 0.5px 넘칠 수 있어 계산된 폭(변형 전 소수 폭)을 쓴다
    const w = parseFloat(getComputedStyle(el).width);
    const room = parseFloat(getComputedStyle(box).width);
    const anchor = (x(h) / VW) * room;
    const left = tip.left ? anchor - w - 10 : anchor + 10;
    const shift = left < 0 ? -left : left + w > room ? room - left - w : 0;
    el.style.translate = shift ? `${shift}px 0` : "";
  });
  // 기록이 늘면 큰 금액이 이전 값에서 굴러 바뀐다 (홈 예산 카드와 같은 useRolling)
  const shownAt = pickedAt >= 0 ? pickedAt : null;
  const spentShown = useRolling(shownAt === null ? spent : now[shownAt] ?? 0);
  const daySpent = shownAt === null ? 0 : (now[shownAt] ?? 0) - (now[shownAt - 1] ?? 0);
  const mark = h ?? shownAt;
  const which = monthName(month, live ? month : "");
  return (
    <section className="curve" aria-labelledby="curve-h">
      <h2 id="curve-h" className="lg-title">
        <span>{shownAt !== null ? `${monthDay(days[shownAt])}까지 쓴 돈` : `${which} 쓴 돈 · 공동과 두 사람 용돈`}</span>
        <span className="lg-total"><BreakableAmount value={spentShown} unit={<small>원</small>} /></span>
      </h2>
      <p className="curve-sub">
        {shownAt !== null ? (
          <>이날 하루에 <b>{num(daySpent)}원</b> 썼어요</>
        ) : upto < 0 ? "아직 시작하지 않은 달이에요"
          : compare === "loading" ? "지난달 기록을 불러오고 있어요"
          : compare === "failed" ? "지난달 기록을 불러오지 못해 비교하지 못했어요"
          : prevRows.length === 0 ? "지난달 기록이 없어 비교하지 않았어요"
          : (
          <>
            {live ? "지난달 이맘때" : `${monthLabel(prevMonth)}`}보다 {diff === 0 ? "똑같이 썼어요" : <><b>{num(Math.abs(diff))}원</b> {diff > 0 ? "더" : "덜"} 썼어요</>}
          </>
        )}
      </p>

      <div className="curve-controls">
        <div className={`curve-legend${view === "daily" ? " off" : ""}`} aria-hidden="true">
          <span className="now"><LegendLine />{live ? "이번 달" : monthLabel(month)}</span>
          <span className="then"><LegendLine />{live ? "지난달" : monthLabel(prevMonth)}</span>
        </div>
        <button type="button" className="lg-view" onClick={() => setView((v) => (v === "sum" ? "daily" : "sum"))}>
          {view === "sum" ? "하루별로 보기" : "누적으로 보기"}
        </button>
      </div>
      {/* 누적 ↔ 하루별: 옛 그래프는 흐려지며 빠지고 새 그래프가 떠오르며, 카드 높이가 따라간다 (Morph) */}
      <Morph track=":scope > *">
      {view === "daily" ? (
        <div className="curve-daily">{daily}</div>
      ) : (
      <>
      <div className="curve-plot" ref={plot}>
        <svg
          ref={svg}
          viewBox={`0 0 ${VW} ${VH}`}
          role="img"
          aria-label={`이번 달 누적 ${num(spent)}원, 지난달 같은 날 ${num(prevAt)}원`}
          // 누르고 있으면 날짜를 보고, 옆으로 끌면 날짜가 이어서 바뀐다 — 카드 옮기기(꾹 누르기)·달 넘기기(쓸기)는 여기서 시작하지 않는다
          data-no-arrange=""
          data-no-swipe=""
          onPointerDown={pick}
          onPointerUp={(e) => {
            pick(e);
            const day = days[dayAt(e)];
            if (upto >= 0 && day) onPick(day);
          }}
          onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons ? pick(e) : undefined)}
          onPointerLeave={() => setHover(null)}
          onPointerCancel={() => setHover(null)}
        >
          <line className="grid" x1={PAD.l} x2={VW - PAD.r} y1={y(0)} y2={y(0)} />
          <text className="ax" x={PAD.l} y={VH - 6}>{md(days[0])}</text>
          <text className="ax" x={VW - PAD.r} y={VH - 6} textAnchor="end">{md(days[n - 1])}</text>
          {(shownAt !== null || live) && axisAt(shownAt ?? upto) && (
            <text className="ax on" x={x(shownAt ?? upto)} y={VH - 6} textAnchor="middle">{shownAt !== null ? md(days[shownAt]) : "오늘"}</text>
          )}
          {live && shownAt === null && <line className="today" x1={x(upto)} x2={x(upto)} y1={PAD.t} y2={PAD.t + PH} />}
          {then.length > 1 && <path className="then" d={line(then)} />}
          {area && <path className="fill" d={area} />}
          {now.length > 1 && <path className="now" d={line(now)} />}
          {now.length > 0 && <circle className="end" cx={x(now.length - 1)} cy={y(spent)} r={4.5} />}
          {mark !== null && (
            <g className={`cross${leaving && shownAt === null ? " off" : ""}`}>
              <line x1={x(mark)} x2={x(mark)} y1={PAD.t} y2={PAD.t + PH} />
              {then[mark] !== undefined && <circle className="then" cx={x(mark)} cy={y(then[mark])} r={4} />}
              {now[mark] !== undefined && <circle className="now" cx={x(mark)} cy={y(now[mark])} r={4} />}
            </g>
          )}
        </svg>
        {upto >= 0 && (
          <input
            type="range"
            className="curve-range"
            aria-label="날짜 고르기"
            min={0}
            max={upto}
            value={shownAt ?? upto}
            aria-valuetext={`${monthDay(days[shownAt ?? upto])}까지 ${num(now[shownAt ?? upto])}원`}
            onChange={(e) => onPick(days[Number(e.target.value)])}
          />
        )}
        {h !== null && tip && (
          <div
            ref={tipEl}
            className={`curve-tip ${tip.left ? "to-l" : ""}${leaving ? " off" : ""}`}
            onTransitionEnd={() => {
              if (leaving) setHeld(null);
            }}
            style={{ left: `${(x(h) / VW) * 100}%`, ...(tip.top ? { top: `${(PAD.t / VH) * 100}%` } : { bottom: `${(PAD.b / VH) * 100}%` }) }}
            aria-hidden="true"
          >
            <b>{Number(days[h].slice(5, 7))}월 {Number(days[h].slice(8))}일</b>
            {now[h] !== undefined && <span className="now">이번 달 {num(now[h])}원</span>}
            {then[h] !== undefined && <span className="then">지난달 {num(then[h])}원</span>}
          </div>
        )}
      </div>

      <table className="sr-only">
        <caption>날짜별 누적 지출</caption>
        <thead>
          <tr><th>날짜</th><th>이번 달</th><th>지난달</th></tr>
        </thead>
        <tbody>
          {days.map((d, i) => (
            <tr key={d}><td>{md(d)}</td><td>{now[i] !== undefined ? `${num(now[i])}원` : "–"}</td><td>{then[i] !== undefined ? `${num(then[i])}원` : "–"}</td></tr>
          ))}
        </tbody>
      </table>
      </>
      )}
      </Morph>

    </section>
  );
}
