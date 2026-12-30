"use client";

import { useState } from "react";
import { useData } from "@/lib/store";
import { MAX_WEDDING, weddingTotals } from "@/lib/wedding";
import { num } from "@/lib/format";
import { amountError } from "@/components/ds/logic";
import { Button } from "@/components/ds/Button";
import { Sheet } from "@/components/ds/Sheet";
import { BigAmount } from "@/components/plan/BigAmount";
import { usePlanPane } from "@/components/plan/pane";
import { rangeText } from "./parts";

/** 결혼 준비로 지금 모아 둔 돈 */
export function SavedSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data, upsert, toast } = useData();
  const pane = usePlanPane();
  /** 창을 연 때의 설정 — 그 rev 로 보내야 그사이 상대가 고친 것을 옛 화면 값으로 덮지 않는다 */
  const [opened, setOpened] = useState(data.settings);
  const now = opened.wedding_saved ?? null;
  const [value, setValue] = useState<number | null>(null);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setOpened(data.settings);
      setValue(data.settings.wedding_saved ?? null);
    }
  }
  const error = amountError(value, MAX_WEDDING);
  const { toSave } = weddingTotals({ ...data, settings: { ...data.settings, wedding_saved: value } });
  const save = async () => {
    if (error) return document.getElementById("wd-saved")?.focus();
    onOpenChange(false);
    if (value !== now && (await upsert("settings", [{ ...opened, wedding_saved: value }]))) toast(value === null ? "모아 둔 돈을 비웠어요" : `모아 둔 돈을 ${num(value)}원으로 적었어요`);
  };
  return (
    <Sheet
      {...pane}
      open={open}
      onOpenChange={onOpenChange}
      typing
      className="wd-sheet"
      keep={value !== now}
      title="모아 둔 돈"
      footer={
        <Button size="lg" block onClick={() => void save()}>
          저장
        </Button>
      }
    >
      <BigAmount id="wd-saved" value={value} onChange={setValue} error={error}>
        낸 돈은 빼고 지금 남아 있는 돈을 적어요
      </BigAmount>
      {value !== null && !error && <p className="pl-note wd-center">{toSave.max > 0 ? `식 전까지 ${rangeText(toSave)} 더 모으면 돼요` : "식 전까지 준비할 돈을 다 모았어요"}</p>}
    </Sheet>
  );
}
