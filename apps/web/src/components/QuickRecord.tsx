"use client";

import { useMemo, useState } from "react";
import type { Preset } from "@/lib/categories";
import type { Spending } from "@/lib/types";
import { useData } from "@/lib/store";
import { currentMonth } from "@/lib/calc";
import { categoryVisual, presetsOf } from "@/lib/categories";
import { num } from "@/lib/format";
import { haptic } from "@/lib/native";
import { afterSheet, CategoryIcon, Sheet } from "./ui";
import { useSheets } from "./Shell";
import { newId } from "./SpendingSheet";
import { useReceipt } from "./Receipt";

/**
 * 가계부 맨 위 "자주 쓰는 지출" — 칸을 누르면 "이 금액 그대로 기록할까요?"를 묻고,
 * [그대로 기록]은 시트 없이 오늘 날짜로 바로 적어 영수증 토스트(되돌리기)로 끝나고, [금액 바꾸기]는 기록 시트를 그 값으로 채워 금액칸을 잡아 준다.
 * 두 번 이상 쓴 것만 보인다(한 번 쓴 것은 시트의 목록에서). 이번 달을 볼 때만.
 */
export function QuickRecord() {
  const { data, me, today, month, upsert } = useData();
  const { openSpending } = useSheets();
  const receipt = useReceipt();
  const presets = useMemo(() => presetsOf(data, today).filter((p) => p.count >= 2 && p.amount > 0), [data, today]);
  // 닫히는 동안에도 내용이 남도록 고른 것과 열림을 따로 둔다
  const [pick, setPick] = useState<Preset | null>(null);
  const [open, setOpen] = useState(false);
  if (presets.length === 0 || month !== currentMonth(data.settings.cycle_start, today)) return null;

  const accountOf = (p: Preset) => (p.account_id ? data.accounts.find((a) => a.id === p.account_id) : undefined);

  const record = async (p: Preset) => {
    haptic(14);
    setOpen(false);
    const acc = accountOf(p);
    // 시트의 자주 쓰는 지출과 같은 규칙: 상대 용돈으로 쓴 기록이었으면 내 용돈으로
    const row: Spending = {
      id: newId(),
      date: today,
      amount: p.amount,
      category_id: p.category_id,
      pay_kind: p.pay_kind,
      account_id: acc?.id ?? null,
      owner: p.owner === "joint" ? "joint" : me,
      paid_by: acc && acc.owner !== "joint" ? acc.owner : me,
      memo: p.memo,
      created_at: new Date().toISOString(),
      installment_months: 1,
      source: "preset",
    };
    if (await upsert("spendings", [row])) receipt(data, row);
  };

  const change = (p: Preset) => {
    setOpen(false);
    afterSheet(() => openSpending(undefined, p));
  };

  const cat = pick ? data.categories.find((c) => c.id === pick.category_id) : undefined;
  const payLabel = pick ? (pick.pay_kind === "card" ? accountOf(pick)?.name ?? "카드" : pick.pay_kind === "cash" ? "현금" : "계좌이체") : "";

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
          pick && (
            <>
              <button type="button" className="btn secondary" onClick={() => change(pick)}>
                금액 바꾸기
              </button>
              <button type="button" className="btn block" onClick={() => void record(pick)}>
                {num(pick.amount)}원 기록하기
              </button>
            </>
          )
        }
      >
        {pick && (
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
                <dt>결제</dt>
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
