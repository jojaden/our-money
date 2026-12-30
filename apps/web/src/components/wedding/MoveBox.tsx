"use client";

import { useState } from "react";
import type { Spending } from "@/lib/types";
import { answer, useAnswered } from "@/lib/answered";
import { useData } from "@/lib/store";
import { num } from "@/lib/format";
import { haptic } from "@/lib/native";
import { fromSpending, lineName, linesFor, linkOps, payOps } from "@/lib/wedding";
import { Button } from "@/components/ds/Button";
import { RadioGroup, radioTab } from "@/components/ds/RadioGroup";
import { dayText, settleNote } from "./parts";

/** 가계부에 적힌 카드 결제가 결혼 준비에서 낼 돈(또는 이미 낸 돈)과 같은 금액이면 옮기겠는지 묻는다. 맞는 것이 여럿이면 고르게 한다 */
export function MoveBox({ spending, onMoved }: { spending: Spending; onMoved: () => void }) {
  const { data, today, batch, latest, toast } = useData();
  const answered = useAnswered();
  const [picked, setPicked] = useState<string | null>(null);
  const lines = linesFor(data, spending);
  const key = `wedding-no:${spending.id}`;
  if (!lines.length || answered(key)) return null;
  const line = lines.length === 1 ? lines[0] : (lines.find((l) => l.payment.id === picked) ?? null);
  const paid = lines.every((l) => l.paid);
  const settled = settleNote(data, spending);

  const move = async () => {
    if (!line) return;
    haptic(14);
    onMoved();
    const change = line.paid ? linkOps(line.payment, spending) : payOps(line, { ...fromSpending(spending), paid_by: spending.paid_by });
    if (!(await batch(change.ops))) return;
    toast(`${lineName(line)} 낸 돈으로 옮겼어요 · 생활비에서 빠져요`, () => {
      const now = latest();
      if (now) void batch(change.undo(now));
    });
  };

  return (
    <section className="wd-move" aria-labelledby="wd-move-h">
      <h3 id="wd-move-h">결혼 준비로 낸 돈인가요</h3>
      <p>
        {lines.length > 1
          ? `금액이 ${num(spending.amount)}원인 것이 여러 개예요. 어느 것인지 골라 주세요.`
          : paid
            ? `이미 냈다고 적은 ${lineName(lines[0])} ${num(spending.amount)}원과 같아요. 옮기지 않으면 카드값에 두 번 들어가요.`
            : `${lineName(lines[0])} ${num(spending.amount)}원과 금액이 같아요. 옮기면 생활비와 예산에서 빠지고 카드값은 그대로예요.`}
      </p>
      {lines.length > 1 && (
        <RadioGroup className="pl-group" aria-label="옮길 결혼 준비 항목">
          {lines.map((l, i) => (
            <button key={l.payment.id} type="button" className="pl-radio" role="radio" aria-checked={picked === l.payment.id} tabIndex={radioTab(picked === l.payment.id, i, picked !== null)} onClick={() => setPicked(l.payment.id)}>
              <i aria-hidden="true" />
              <span>{[lineName(l), l.paid ? "이미 냈어요" : l.due && dayText(l.due, today)].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
        </RadioGroup>
      )}
      {settled && <p className="warn">{settled}</p>}
      <div className="wd-two">
        <Button variant="gray" size="sm" onClick={() => answer(key)}>
          아니에요
        </Button>
        <Button variant="tinted" size="sm" disabled={!line} onClick={() => void move()}>
          결혼 준비로 옮기기
        </Button>
      </div>
    </section>
  );
}
