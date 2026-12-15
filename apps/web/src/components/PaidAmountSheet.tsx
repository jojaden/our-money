"use client";

import { useState } from "react";
import type { MonthItem } from "@/lib/types";
import { useData } from "@/lib/store";
import { actualAmount } from "@/lib/calc";
import { num } from "@/lib/format";
import { Sheet } from "./ds/Sheet";
import { amountError, MAX_AMOUNT } from "./ds/logic";
import { AmountInput } from "./ds/AmountInput";
import { Label } from "./ds/Label";
import { Button } from "./ds/Button";

/**
 * 납부한 항목이 플랜 금액과 다르게 나갔을 때(관리비·통신비 등) 실제 금액을 적는다.
 * 열 때마다 새 key 로 그려서 입력값이 그때의 금액에서 시작한다.
 */
export function PaidAmountSheet({ open, onOpenChange, item }: { open: boolean; onOpenChange: (v: boolean) => void; item: MonthItem }) {
  const { upsert, toast } = useData();
  const [amount, setAmount] = useState<number | null>(() => actualAmount(item));
  const [tried, setTried] = useState(false);
  const error = amountError(amount, MAX_AMOUNT) ?? (amount === null ? "낸 금액을 적어 주세요. 플랜과 같으면 ‘플랜대로’를 눌러요." : null);

  const save = async () => {
    if (error) {
      setTried(true);
      requestAnimationFrame(() => document.getElementById("paid-amount")?.focus());
      return;
    }
    onOpenChange(false);
    // 플랜과 같으면 비워 둔다 (플랜 금액을 나중에 고쳐도 따라가게)
    const ok = await upsert("month_items", [{ ...item, paid_amount: amount === item.amount ? null : amount }]);
    if (ok) toast("저장했어요");
  };

  return (
    <Sheet
      open={open}
      page
      onOpenChange={onOpenChange}
      title="실제로 낸 금액"
      footer={
        <Button size="lg" block onClick={() => void save()}>
          저장
        </Button>
      }
    >
      <p className="sheet-lead">
        {item.name} · 플랜 <span className="num">{num(item.amount)}원</span>
      </p>
      <Label className="sr-only" htmlFor="paid-amount">
        실제로 낸 금액 (원)
      </Label>
      <div className="bigamount">
        <AmountInput
          bare
          className=""
          id="paid-amount"
          enterKeyHint="done"
          value={amount}
          error={tried && error ? "paid-error" : undefined}
          onChange={setAmount}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
          }}
        />
        <span className="unit" aria-hidden="true">원</span>
      </div>
      {tried && error && <p className="cap-hint" id="paid-error">{error}</p>}
      {amount !== item.amount && (
        <div className="quick">
          <button type="button" onClick={() => setAmount(item.amount)}>
            플랜대로
          </button>
        </div>
      )}
    </Sheet>
  );
}
