"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { currentMonth, monthOf } from "@/lib/calc";
import { addDays, spentByDay, weekOf } from "@/lib/calendar";
import { monthDay, monthLabel, num, weekday } from "@/lib/format";
import { dayAmountParts, defaultDay, weekTitle } from "@/lib/homeDay";
import { useData } from "@/lib/store";
import { IconButton } from "./ds/Button";
import { calendarGridIndex } from "./ds/logic";
import { DayRecords } from "./HomeRecords";

interface Pick {
  date: string;
  month: string;
  /** 다른 가계부 월의 날을 누른 때의 월 — 월이 넘어가는 동안에도 누른 날을 보인다 */
  from?: string;
}

const savedDay = (): string | undefined => (typeof window === "undefined" ? undefined : window.history.state?.homeDay);

/**
 * 홈에서 보고 있는 날. 오늘이 아닌 날을 고르면 뒤로 가기 한 단계(history 의 homeDay)를 쌓고, 뒤로 가면 오늘로 돌아온다.
 * useBackToClose 는 '열린 시트' 표시를 남겨 다른 화면으로 가는 길과 월 되돌리기를 막으므로 쓰지 않는다.
 */
export function useHomeDay() {
  const { data, month, today, setMonth } = useData();
  const start = data.settings.cycle_start;
  const now = currentMonth(start, today);
  const [pick, setPick] = useState<Pick | null>(() => {
    const date = savedDay();
    return date ? { date, month: monthOf(date, start) } : null;
  });
  const [shownMonth, setShownMonth] = useState(month);
  if (shownMonth !== month) {
    setShownMonth(month);
    setPick(pick?.month === month ? { date: pick.date, month } : null);
  }
  const picked = pick && (pick.month === month || pick.from === month) ? pick.date : null;
  const day = picked ?? defaultDay(month, start, today);

  const move = (date: string) => {
    const target = monthOf(date, start);
    setPick(date === today && target === month ? null : { date, month: target, from: month });
    if (target !== month) setMonth(target);
  };
  const latest = useRef({ day, today, month, move });
  useLayoutEffect(() => {
    latest.current = { day, today, month, move };
  });
  const stacked = useRef(Boolean(savedDay()));

  // 월을 넘겨 오늘로 돌아왔으면 쌓아 둔 단계가 헛돌지 않게 뺀다. 시트가 열려 있으면 닫힌 뒤(popstate)에
  const settle = () => {
    const state = window.history.state;
    if (latest.current.day === latest.current.today && state?.homeDay && !state.sheet) window.history.back();
  };
  useEffect(settle, [day, today]);

  useEffect(() => {
    const onPop = () => {
      const saved = savedDay();
      const was = stacked.current;
      stacked.current = Boolean(saved);
      if (was && !saved) latest.current.move(latest.current.today);
      else if (!was && saved) latest.current.move(saved);
      else settle();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = (date: string) => {
    if (date === day) return;
    if (date === today) {
      if (savedDay()) window.history.back();
      else move(date);
      return;
    }
    const state = { ...window.history.state, homeDay: date };
    if (savedDay()) window.history.replaceState(state, "");
    else window.history.pushState(state, "");
    stacked.current = true;
    move(date);
  };
  return { day, picked: picked !== null && day !== defaultDay(month, start, today), current: month === now, go };
}

/** 한 주의 날짜별 쓴 돈과, 고른 날의 내역 */
export function WeekStrip({ day, onPick }: { day: string; onPick: (date: string) => void }) {
  const { data, month, today } = useData();
  const start = data.settings.cycle_start;
  const { from, to } = weekOf(day);
  const cells = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const spent = spentByDay(data, from, to);
  const [focused, setFocused] = useState(day);
  const tabStop = cells.includes(focused) ? focused : day;
  const root = useRef<HTMLDivElement>(null);
  const reveal = useRef(false);
  const pick = (date: string) => {
    setFocused(date);
    if (date === day) return;
    reveal.current = date !== today;
    onPick(date);
  };

  // 폰에서 고른 날의 내역이 화면 아래에 가리면 띠를 남긴 채 보일 만큼만 굴린다
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !reveal.current || monthOf(day, start) !== month) return;
    reveal.current = false;
    if (!matchMedia("(max-width: 1023px)").matches) return;
    const nav = document.querySelector(".navbar")?.getBoundingClientRect().top ?? innerHeight;
    const bar = document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0;
    const box = el.getBoundingClientRect();
    const by = Math.min(box.top - bar - 8, box.bottom - nav + 12);
    if (by > 0) window.scrollBy({ top: by, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [day, month, start]);

  return (
    <div ref={root}>
      <section aria-labelledby="week-h">
        <div className="group-head week-head">
          <h2 id="week-h">{weekTitle(day, today)}</h2>
          {day !== today && (
            <button type="button" className="week-today" onClick={() => pick(today)}>오늘</button>
          )}
          <IconButton icon={ChevronLeft} label="이전 주" onClick={() => pick(addDays(day, -7))} />
          <IconButton icon={ChevronRight} label="다음 주" onClick={() => pick(addDays(day, 7))} />
        </div>
        <div className="week-strip" role="group" aria-label="날짜별 쓴 돈" style={{ ["--col" as string]: cells.indexOf(day) }}>
          {cells.map((d, i) => {
            const amount = spent.get(d) ?? 0;
            const own = monthOf(d, start);
            const beyond = own !== monthOf(day, start);
            return (
              <button
                key={i}
                type="button"
                className={`week-day${d > today ? " future" : ""}${beyond ? " beyond" : ""}`}
                aria-label={`${monthDay(d)} ${weekday(d)} ${amount ? `${num(amount)}원` : "기록 없음"}${beyond ? `, ${monthLabel(own)} 가계부` : ""}`}
                aria-pressed={d === day}
                aria-current={d === today ? "date" : undefined}
                tabIndex={d === tabStop ? 0 : -1}
                onFocus={() => setFocused(d)}
                onKeyDown={(e) => {
                  if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
                  const next = calendarGridIndex(e.key, i, 7);
                  if (next === null) return;
                  e.preventDefault();
                  e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(".week-day")[next]?.focus();
                }}
                onClick={() => pick(d)}
              >
                <span>{weekday(d)[0]}</span>
                <span className="n">{Number(d.slice(8))}</span>
                <span className="v">
                  {amount ? dayAmountParts(amount).map((unit, k) => <Fragment key={k}>{k > 0 && " "}<span>{unit.map((part, j) => <Fragment key={j}>{j > 0 && <wbr />}{part}</Fragment>)}</span></Fragment>) : "–"}
                </span>
              </button>
            );
          })}
        </div>
      </section>
      <div className="day-body" key={day}><DayRecords date={day} /></div>
    </div>
  );
}
