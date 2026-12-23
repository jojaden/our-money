"use client";

import { useState } from "react";
import { CalendarDays, Layers, ListChecks, ListTodo } from "lucide-react";
import { CAL_LAYERS, CAL_LAYER_NAME, setCalLayer, useCalLayer, type CalLayer } from "@/lib/calendarLayer";
import { IconButton } from "./ds/Button";
import { Segmented } from "./ds/Segmented";
import { Sheet } from "./ds/Sheet";
import { Money } from "./ui";

const LAYER_ICON = { all: Layers, check: ListChecks, event: CalendarDays };
const LAYER_NOTE: Record<CalLayer, string> = {
  all: "일정 이름과 납부 표시, 그날 쓴 돈이 모두 보여요.",
  check: "카드값·이체·할 일을 이름으로 보여요. 일정은 점으로만 남아요.",
  event: "일정 이름만 보여요. 납부 표시와 금액은 숨겨요.",
};

/** 월간 달력 위 한 줄 — 왼쪽은 이번 달 일정 수와 쓴 돈(누르면 목록), 오른쪽은 표시 항목과 모아 보기 */
export function CalendarSummary({ events, spent, onOpen, onMore }: { events: number; spent: number; onOpen: (kind: "events" | "spent", from: HTMLElement) => void; onMore: () => void }) {
  const layer = useCalLayer();
  const [picking, setPicking] = useState(false);
  return (
    <div className="cal-summary">
      <div className="cal-sums">
        {events > 0 && (
          <button type="button" className="cal-sum" aria-haspopup="dialog" onClick={(e) => onOpen("events", e.currentTarget)}>
            일정 <b>{events}개</b>
          </button>
        )}
        {spent > 0 && (
          <button type="button" className="cal-sum" aria-haspopup="dialog" onClick={(e) => onOpen("spent", e.currentTarget)}>
            쓴 돈 <Money value={spent} />
          </button>
        )}
      </div>
      <IconButton icon={LAYER_ICON[layer]} label={`표시 항목, ${CAL_LAYER_NAME[layer]}`} aria-haspopup="dialog" className={layer === "all" ? undefined : "on"} onClick={() => setPicking(true)} />
      <IconButton icon={ListTodo} label="모아 보기" onClick={onMore} />
      <Sheet open={picking} onOpenChange={setPicking} title="달력에 표시할 항목">
        <Segmented label="표시 항목" value={layer} onChange={setCalLayer} options={CAL_LAYERS.map((value) => ({ value, label: CAL_LAYER_NAME[value] }))} />
        <p className="cal-layer-note" aria-live="polite">{LAYER_NOTE[layer]}</p>
      </Sheet>
    </div>
  );
}
