"use client";

import { useState } from "react";
import { useData } from "@/lib/store";
import { currentMonth, monthRow, periodOf } from "@/lib/calc";
import { addDays } from "@/lib/calendar";
import { monthLabel, parseYmd } from "@/lib/format";
import { Morph } from "./Morph";
import { MonthReportSheet } from "./MonthReport";
import { haptic } from "@/lib/native";

/**
 * 체크 화면 맨 아래 — 그달 마감. 마감은 표시만 하고 잠그지 않는다(고치기는 그대로, 다시 열 수 있다).
 * 마감은 그달이 끝난 뒤에만 한다 — 이번 달에는 언제부터 마감할 수 있는지만 알리고, 새 달이 되면 홈·종이 묻는다(ClosePrompt).
 */
export function MonthClose({ month }: { month: string }) {
  const { data, today, batch, toast } = useData();
  const m = monthRow(data, month);
  const [report, setReport] = useState(false);
  if (!m) return null;
  const label = monthLabel(month);
  const closed = m.closed_at ? new Date(m.closed_at) : null;
  const ended = month < currentMonth(data.settings.cycle_start, today);
  const opens = parseYmd(addDays(periodOf(month, data.settings.cycle_start).last, 1));

  const setClosed = async (on: boolean) => {
    haptic(on ? [12, 40, 12] : 8);
    const save = (closed_at: string | null) => batch([{ table: "months", op: "upsert", rows: [{ id: m.id, rev: m.rev, closed_at }] }]);
    const ok = await save(on ? new Date().toISOString() : null);
    if (!ok) return;
    toast(on ? `${label}을 마감했어요` : `${label}을 다시 열었어요`, () => void save(m.closed_at ?? null));
  };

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
      <Morph className="card month-close" track=":scope > *">
        <div className="card-foot close-row">
          {closed ? (
            <>
              <span className="s">
                {closed.getMonth() + 1}월 {closed.getDate()}일에 마감했어요
              </span>
              <button type="button" className="btn ghost" onClick={() => void setClosed(false)}>
                다시 열기
              </button>
            </>
          ) : ended ? (
            <button type="button" className="btn block" onClick={() => void setClosed(true)}>
              {label} 마감하기
            </button>
          ) : (
            <span className="s">
              {opens.getMonth() + 1}월 {opens.getDate()}일부터 마감할 수 있어요
            </span>
          )}
        </div>
      </Morph>
      {ended && <MonthReportSheet month={month} open={report} onOpenChange={setReport} />}
    </section>
  );
}
