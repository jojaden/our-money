"use client";

import { useEffect, useMemo, useRef } from "react";
import { useData } from "@/lib/store";
import { currentMonth } from "@/lib/calc";
import { widgetCalendar } from "@/lib/calendar";
import { ymd } from "@/lib/format";
import { widgetExtra } from "@/lib/widget";
import { toApp } from "@/lib/native";
import { useTasks } from "./tasks";

/** 위젯에 "오전 9:12 기준"으로 보일 시각 — 이 숫자를 계산한 때 */
const stamp = () => {
  const d = new Date();
  return `${ymd(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/**
 * 안드로이드 앱 안에서만: 홈 화면 달력 위젯의 웹 쪽 (폰 쪽은 apps/mobile androidApp widget/CalendarWidget.kt).
 * - 이번 달·다음 달 달력 요약과 보낼 것, 쓸 수 있는 돈을 앱에 넘긴다 — 바뀔 때와 앱으로 돌아올 때. 위젯은 로그인이 없어 이것만 그린다.
 * - 위젯을 눌러 이미 열린 앱으로 왔을 때 달력으로 옮기는 것은 Shell 이 한다 ("ourmoney-open").
 */
export function CalendarSync() {
  const { data, today, me } = useData();
  const month = currentMonth(data.settings.cycle_start, today);
  const { tasks } = useTasks(month);
  const cal = useMemo(() => ({ ...widgetCalendar(data, today), ...widgetExtra(data, me, today, month, tasks) }), [data, me, today, month, tasks]);
  const latest = useRef<Parameters<typeof toApp>[0] | null>(null);
  const sent = useRef("");
  useEffect(() => {
    const s = JSON.stringify(cal);
    if (s === sent.current) return;
    sent.current = s;
    latest.current = { type: "calendar", ...cal, at: stamp() };
    toApp(latest.current);
  }, [cal]);

  useEffect(() => {
    // 자정을 넘겨 다시 열었거나 앱이 요약을 잃었어도 다시 그리게
    // (시각은 계산한 때 그대로 — 연결이 끊겨 새로 받지 못한 숫자가 방금 것처럼 보이지 않게)
    const resend = () => latest.current && toApp(latest.current);
    window.addEventListener("ourmoney-resume", resend);
    return () => window.removeEventListener("ourmoney-resume", resend);
  }, []);

  return null;
}
