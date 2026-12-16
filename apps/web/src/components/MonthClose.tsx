"use client";

import { useState } from "react";
import { useData } from "@/lib/store";
import { currentMonth, monthRow, periodOf } from "@/lib/calc";
import { addDays } from "@/lib/calendar";
import { monthLabel, parseYmd } from "@/lib/format";
import { Morph } from "./Morph";
import { MonthReportSheet } from "./MonthReport";
import { haptic } from "@/lib/native";
import { Button } from "./ds/Button";
import { Card } from "./ds/Card";

/**
 * 체크 화면 맨 아래 — 그달 마감. 마감은 표시만 하고 잠그지 않는다(고치기는 그대로, 다시 열 수 있다).
 * 마감은 그달이 끝난 뒤에만 한다 — 이번 달에는 언제부터 마감할 수 있는지만 알리고, 새 달이 되면 홈·종이 묻는다(ClosePrompt).
 */
export function MonthClose({ month }: { month: string }) {
  const { data, today, batchResult, toast } = useData();
  const m = monthRow(data, month);
  const [report, setReport] = useState(false);
  if (!m) return null;
  const label = monthLabel(month);
  const closed = m.closed_at ? new Date(m.closed_at) : null;
  const ended = month < currentMonth(data.settings.cycle_start, today);
  const opens = parseYmd(addDays(periodOf(month, data.settings.cycle_start).last, 1));

  const setClosed = async (on: boolean) => {
    haptic(on ? [12, 40, 12] : 8);
    const save = (closed_at: string | null) => batchResult([{ table: "months", op: "upsert", rows: [{ id: m.id, rev: m.rev, closed_at }] }]);
    const result = await save(on ? new Date().toISOString() : null);
    const undo = () => void save(m.closed_at ?? null);
    const completed = on ? `${label}을 마감했어요` : `${label}을 다시 열었어요`;
    if (result === "queued") toast(`${label} ${on ? "마감 상태" : "다시 연 상태"}를 이 기기에 적어 뒀어요 · 연결되면 자동으로 보내요`, undo, { queued: `${completed} · 저장을 보냈어요` });
    if (result === "saved") toast(completed, undo);
  };

  const onError = () => toast(`${label}의 마감 상태를 바꾸지 못했어요. 다시 시도해 주세요`, undefined, { error: true, key: "month-close-failed" });

  return (
    <section className="group" id="month-close" aria-labelledby="close-h">
      <div className="group-head">
        <h2 id="close-h">{label} 마무리</h2>
        {ended && (
          <button type="button" className="aside" onClick={() => setReport(true)}>
            결산 보기
          </button>
        )}
      </div>
      <Card as={Morph} className="month-close" track=":scope > *">
        <div className="card-foot close-row">
          {closed ? (
            <>
              <span className="s">
                {closed.getMonth() + 1}월 {closed.getDate()}일에 마감했어요
              </span>
              <Button variant="plain" onClick={() => setClosed(false)} onActionError={onError}>
                다시 열기
              </Button>
            </>
          ) : ended ? (
            <Button size="lg" block onClick={() => setClosed(true)} onActionError={onError}>
              {label} 마감하기
            </Button>
          ) : (
            <span className="s">
              {opens.getMonth() + 1}월 {opens.getDate()}일부터 마감할 수 있어요
            </span>
          )}
        </div>
      </Card>
      {ended && <MonthReportSheet month={month} open={report} onOpenChange={setReport} />}
    </section>
  );
}
