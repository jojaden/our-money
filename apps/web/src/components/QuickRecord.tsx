"use client";

import { useMemo, useState } from "react";
import type { Preset } from "@/lib/categories";
import type { Spending } from "@/lib/types";
import { upsertOp } from "@/lib/repo";
import { useData } from "@/lib/store";
import { currentMonth, nameOf } from "@/lib/calc";
import { categoryVisual, presetsOf, quickRecordPayment } from "@/lib/categories";
import { num } from "@/lib/format";
import { haptic } from "@/lib/native";
import { CategoryIcon } from "./ui";
import { afterSheet } from "./ds/Layer";
import { Sheet } from "./ds/Sheet";
import { useSheets } from "./Shell";
import { newId } from "./SpendingSheet";
import { useReceipt } from "./Receipt";
import { Button } from "./ds/Button";

/**
 * 가계부 맨 위 "자주 쓰는 지출" — 칸을 누르면 "이 금액 그대로 기록할까요?"를 묻고,
 * 확인하고 기록하면 오늘 날짜로 적어 영수증 토스트로 끝나고, [내용 바꾸기]는 채운 기록 시트를 연다.
 * 두 번 이상 쓴 것만 보인다(한 번 쓴 것은 시트의 목록에서). 이번 달을 볼 때만.
 */
export function QuickRecord() {
  const { data, me, today, month, batchResult } = useData();
  const { openSpending } = useSheets();
  const receipt = useReceipt();
  const presets = useMemo(() => presetsOf(data, today).filter((p) => p.count >= 2 && p.amount > 0), [data, today]);
  // 닫히는 동안에도 내용이 남도록 고른 것과 열림을 따로 둔다
  const [pick, setPick] = useState<Preset | null>(null);
  const [open, setOpen] = useState(false);
  if (presets.length === 0 || month !== currentMonth(data.settings.cycle_start, today)) return null;

  const payment = pick ? quickRecordPayment(pick, data.accounts, me) : null;
  const account = data.accounts.find((a) => a.id === payment?.account_id);
  const payLabel = pick ? account?.name ?? (pick.pay_kind === "card" ? "카드" : pick.pay_kind === "cash" ? "현금" : "계좌이체") : "";

  const record = async (p: Preset, details: ReturnType<typeof quickRecordPayment>) => {
    haptic(14);
    setOpen(false);
    const row: Spending = {
      id: newId(),
      date: today,
      amount: p.amount,
      category_id: p.category_id,
      pay_kind: p.pay_kind,
      ...details,
      memo: p.memo,
      created_at: new Date().toISOString(),
      installment_months: 1,
      source: "preset",
    };
    const result = await batchResult([upsertOp("spendings", [row])]);
    if (result === "saved" || result === "queued") receipt(data, row, result);
  };

  const change = (p: Preset) => {
    setOpen(false);
    afterSheet(() => openSpending(undefined, p));
  };

  const cat = pick ? data.categories.find((c) => c.id === pick.category_id) : undefined;

  return (
    <>
      <section className="group quick-record" aria-labelledby="quick-h">
        <div className="group-head">
          <h2 id="quick-h">자주 쓰는 지출</h2>
          <span className="aside">눌러서 바로 기록해요</span>
        </div>
        <div className="presets">
          {presets.map((p) => {
            const c = data.categories.find((x) => x.id === p.category_id);
            return (
              <button
                key={p.memo}
                type="button"
                className="preset"
                aria-label={`${p.memo} ${num(p.amount)}원 기록하기`}
                onClick={() => {
                  setPick(p);
                  setOpen(true);
                }}
              >
                <CategoryIcon visual={categoryVisual(c?.name)} size="sm" />
                <span>
                  <span className="t" style={{ display: "block" }}>
                    {p.memo}
                  </span>
                  <span className="s" style={{ display: "block" }}>
                    {num(p.amount)}원
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={pick?.memo ?? ""}
        footer={
          pick && payment && (
            <>
              <Button variant="tinted" onClick={() => change(pick)}>
                내용 바꾸기
              </Button>
              <Button size="lg" block onClick={() => void record(pick, payment)}>
                {num(pick.amount)}원 기록하기
              </Button>
            </>
          )
        }
      >
        {pick && payment && (
          <div className="quick-ask">
            <p className="q">이 금액 그대로 기록할까요?</p>
            <p className="amt num">
              {num(pick.amount)}
              <small>원</small>
            </p>
            <dl className="meta">
              <div>
                <dt>분류</dt>
                <dd>{cat?.name ?? "분류 없음"}</dd>
              </div>
              <div>
                <dt>예산</dt>
                <dd>{payment.owner === "joint" ? "공동 생활비" : `${nameOf(data.settings, payment.owner)} 용돈`}</dd>
              </div>
              <div>
                <dt>결제자</dt>
                <dd>{nameOf(data.settings, payment.paid_by)}</dd>
              </div>
              <div>
                <dt>결제 수단</dt>
                <dd>{payLabel}</dd>
              </div>
              <div>
                <dt>날짜</dt>
                <dd>오늘</dd>
              </div>
            </dl>
          </div>
        )}
      </Sheet>
    </>
  );
}
