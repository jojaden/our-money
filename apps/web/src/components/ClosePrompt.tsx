"use client";

import { useState } from "react";
import { useData } from "@/lib/store";
import { addMonths, currentMonth, livingStatus, monthRow } from "@/lib/calc";
import { addDays } from "@/lib/calendar";
import { monthLabel } from "@/lib/format";
import { haptic } from "@/lib/native";
import { useTasks } from "./tasks";
import { MonthReportSheet } from "./MonthReport";
import { Button } from "./ds/Button";
import { Card, CardHeader } from "./ds/Card";

const LATER_KEY = "our-money-close-later";
/** "나중에"를 누르면 홈 카드를 며칠 숨기나 (종에는 그대로 남는다) */
const LATER_DAYS = 3;

/**
 * 지난달 마감 묻기 — 새 가계부 달이 시작됐는데 바로 앞 달을 아직 마감하지 않았으면.
 * 마감은 그달이 끝난 뒤에만 한다(이번 달에는 묻지 않는다). 누르면 바로 마감하고 토스트로 알리며 되돌릴 수 있다.
 */
export function usePendingClose() {
  const { data, today, batchResult, toast } = useData();
  const prev = addMonths(currentMonth(data.settings.cycle_start, today), -1);
  const m = monthRow(data, prev);
  const { tasks } = useTasks(prev);
  if (!m || m.closed_at) return null;
  const label = monthLabel(prev);
  const left = tasks.filter((t) => !t.done).length;
  const living = livingStatus(data, prev, today);
  const pct = living.budget > 0 ? Math.round((living.spent / living.budget) * 100) : null;
  const summary = [pct !== null ? `생활비 ${pct}% 썼어요` : "", left > 0 ? `체크 ${left}건 남았어요` : "체크를 모두 끝냈어요"].filter(Boolean).join(" · ");
  const close = async () => {
    haptic([12, 40, 12]);
    const save = (closed_at: string | null) => batchResult([{ table: "months", op: "upsert", rows: [{ id: m.id, rev: m.rev, closed_at }] }]);
    const result = await save(new Date().toISOString());
    // 되돌리기는 빈 칸도 null 로 보낸다 (칸이 없던 줄이면 "바뀐 것 없음"으로 건너뛰어진다)
    const completed = `${label}을 마감했어요`;
    if (result === "queued") toast(`${label} 마감을 이 기기에 적어 뒀어요 · 연결되면 자동으로 보내요`, () => void save(null), { queued: `${completed} · 저장을 보냈어요` });
    if (result === "saved") toast(completed, () => void save(null));
  };
  const onActionError = () => toast(`${label}을 마감하지 못했어요. 다시 마감하기를 눌러 주세요`, undefined, { error: true, key: "month-close-failed" });
  return { month: prev, label, summary, close, onActionError };
}

function readLater(): { month: string; until: string } | null {
  try {
    return JSON.parse(localStorage.getItem(LATER_KEY) ?? "null") as { month: string; until: string } | null;
  } catch {
    return null;
  }
}

/**
 * 홈 맨 위 카드 "10월이 끝났어요" — 화면을 막는 시트 대신 제자리에 둔다(토스 UX: 들어오자마자 가리지 않기).
 * [10월 마감하기]는 바로 마감, [나중에]는 이 기기에서 3일 숨김, "돌아보기"는 그달 결산 한 장(MonthReport).
 */
export function ClosePrompt() {
  const { today } = useData();
  const c = usePendingClose();
  const [later, setLater] = useState(readLater);
  const [report, setReport] = useState(false);
  if (!c || (later && later.month === c.month && today < later.until)) return null;

  const snooze = () => {
    const v = { month: c.month, until: addDays(today, LATER_DAYS) };
    setLater(v);
    try {
      localStorage.setItem(LATER_KEY, JSON.stringify(v));
    } catch {}
  };

  return (
    <Card as="section" className="close-prompt" aria-labelledby="close-prompt-h">
      <CardHeader
        level={2}
        id="close-prompt-h"
        title={`${c.label}이 끝났어요`}
        aside={
          <button type="button" className="aside" onClick={() => setReport(true)}>
            돌아보기
          </button>
        }
      />
      <p className="s">{c.summary}</p>
      <div className="close-prompt-actions">
        <Button variant="tinted" onClick={snooze}>
          나중에
        </Button>
        <Button onClick={c.close} onActionError={c.onActionError}>
          {c.label} 마감하기
        </Button>
      </div>
      <MonthReportSheet month={c.month} open={report} onOpenChange={setReport} />
    </Card>
  );
}
