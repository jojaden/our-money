"use client";

import { useEffect, useMemo, useState } from "react";
import { fresh, useData } from "@/lib/store";
import { itemsOf, missingFromMonth, nameOf } from "@/lib/calc";
import { upsertOp } from "@/lib/repo";
import { GROUP_LABEL } from "@/lib/types";
import { monthLabel } from "@/lib/format";
import { Money } from "./ui";
import { Sheet } from "./ds/Sheet";
import { Switch } from "./ds/Switch";
import { RadioGroup, radioTab } from "./ds/RadioGroup";
import { Button } from "./ds/Button";
import { Badge } from "./ds/Badge";
import { PersonMark } from "./ds/PersonMark";
import { ListRow } from "./ds/ListRow";

/** 다른 달 플랜에서 이 달에 빠진 항목만 골라 가져온다. 이미 있는 항목은 건드리지 않는다. */
export function ImportSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data, month, batchResult, remove, toast } = useData();
  const others = useMemo(() => data.months.map((m) => m.id).filter((id) => id !== month).sort().reverse(), [data.months, month]);
  const [from, setFrom] = useState<string | null>(null);
  const [oneOffs, setOneOffs] = useState(true);

  useEffect(() => {
    if (!open) return;
    setFrom(others.find((id) => id < month) ?? others[0] ?? null);
    setOneOffs(true);
  }, [open, others, month]);

  const missing = from ? missingFromMonth(data, from, month, { oneOffs }) : [];

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="다른 달에서 가져오기"
      footer={
        <Button
          size="lg"
          block
          disabled={missing.length === 0}
          onActionError={() => toast("항목을 가져오지 못했어요. 다른 달에서 가져오기를 다시 열어 주세요", undefined, { error: true, key: "import-failed" })}
          onClick={async () => {
            const added = missing.map(fresh);
            onOpenChange(false);
            const result = await batchResult([upsertOp("month_items", added, { ignoreDuplicates: true })]);
            if (result !== "saved" && result !== "queued") return;
            const undo = () => void remove("month_items", added.map((i) => i.id));
            const completed = `${added.length}개 항목을 가져왔어요`;
            if (result === "queued") toast(`가져올 항목 ${added.length}개를 이 기기에 적어 뒀어요 · 연결되면 자동으로 보내요`, undo, { queued: `${completed} · 저장을 보냈어요` });
            else toast(completed, undo);
          }}
        >
          {missing.length > 0 ? `${missing.length}개 항목 가져오기` : "가져올 항목이 없어요"}
        </Button>
      }
    >
      {others.length === 0 ? (
        <p className="empty">아직 다른 달 플랜이 없어요.</p>
      ) : (
        <>
          <div className="field">
            <span className="label">어느 달에서 가져올까요</span>
            <RadioGroup className="chips" aria-label="가져올 달">
              {others.map((id, i) => (
                <button key={id} type="button" className="chip" role="radio" aria-checked={from === id} tabIndex={radioTab(from === id, i, others.includes(from ?? ""))} onClick={() => setFrom(id)}>
                  {monthLabel(id)} <Badge count={itemsOf(data, id).length} />
                </button>
              ))}
            </RadioGroup>
          </div>
          <div className="field">
            <div className="switchrow">
              <div>
                <div className="t">‘이번 달만’ 항목도 포함</div>
                <div className="s">반복하지 않는 일회성 항목도 같이 가져와요</div>
              </div>
              <Switch on={oneOffs} onChange={setOneOffs} label="이번 달만 항목도 포함" />
            </div>
          </div>
          <div className="field">
            <span className="label">{monthLabel(month)}에 없는 항목</span>
            {missing.length === 0 ? (
              <p className="empty">이미 모두 들어 있어요. 이미 있는 항목은 바꾸지 않아요.</p>
            ) : (
              <div className="rows" style={{ ["--inset" as string]: "40px" }}>
                {missing.map((i) => (
                  <ListRow
                    key={i.id}
                    lead={<PersonMark owner={i.payer} size={24} className="pm-box" />}
                    trail={
                      <div className="r">
                        <Money value={i.amount} />
                      </div>
                    }
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="t">{i.name}</div>
                      <div className="s">
                        {GROUP_LABEL[i.group]} · {nameOf(data.settings, i.payer)}
                        {i.plan_item_id ? "" : " · 이번 달만"}
                      </div>
                    </div>
                  </ListRow>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}
