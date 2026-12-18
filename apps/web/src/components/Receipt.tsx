"use client";

import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { Icon } from "./ds/Icon";
import type { Data, Spending } from "@/lib/types";
import { useData } from "@/lib/store";
import { cardHitOf, dayOf, remainOf } from "@/lib/receipt";
import { num, shortDate } from "@/lib/format";
import { still, tokens } from "./Morph";

/**
 * 숫자가 [from] 에서 [to] 로 세어 내려간다(올라간다). 글자 한 칸만 바꾸므로 레이아웃·다시 그리기 없이 가볍다.
 * 움직임 줄이기면 바로 [to].
 */
function Roll({ from, to, fmt }: { from: number; to: number; fmt: (v: number) => string }) {
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node || from === to || still()) return;
    const ms = tokens().move * 1.6;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / ms);
      // 끝으로 갈수록 느려진다 (easeOutCubic)
      const v = from + (to - from) * (1 - Math.pow(1 - p, 3));
      node.textContent = fmt(Math.round(v));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    node.textContent = fmt(from);
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [from, to, fmt]);
  return (
    <span ref={el} className="num">
      {fmt(to)}
    </span>
  );
}

const left = (v: number) => (v >= 0 ? `${num(v)}원 남음` : `${num(-v)}원 초과`);

/** 저장 직후 토스트 본문 — 방금 적은 돈이 어디에 어떻게 반영됐는지 줄마다 */
function ReceiptBody({ data, row, today }: { data: Data; row: Spending; today: string }) {
  const remain = remainOf(data, row);
  const card = cardHitOf(data, row);
  const day = dayOf(data, row);
  const missingCard = row.pay_kind === "card" && !row.account_id;
  return (
    <>
      <div className="receipt-head">
        <span className="tick">
          <Icon icon={Check} />
        </span>
        {row.memo && <span className="what">{row.memo}</span>}
        <span>
          <b className="num">{num(row.amount)}원</b> 기록했어요
        </span>
      </div>
      <ul className="receipt-lines">
        <li>
          <span>{remain.who}</span>
          {remain.budget === 0 ? <span>에 담겼어요</span> : <Roll from={remain.before} to={remain.after} fmt={left} />}
        </li>
        {card && (
          <li>
            <span>
              {card.name} {card.due ? `${shortDate(card.due)} 결제분` : "결제분"}
            </span>
            <span className="num">
              {num(card.amount)}원
              {/* 방금 적은 돈과 같으면 뻔한 말이라 빼고, 할부처럼 이번 결제분에는 일부만 들어갔을 때만 */}
              {card.delta !== row.amount && (
                <small> ({card.delta > 0 ? "+" : "−"}{num(Math.abs(card.delta))})</small>
              )}
            </span>
          </li>
        )}
        {missingCard && (
          <li>
            <span>카드를 정하지 않아 카드값에는 안 잡혀요</span>
          </li>
        )}
        <li>
          <span>{row.date === today ? "오늘" : shortDate(row.date)}</span>
          <span className="num">{day.count > 1 ? `${day.count}건 · ${num(day.total)}원` : "첫 기록"}</span>
        </li>
      </ul>
    </>
  );
}

/**
 * 새 지출을 저장한 직후의 영수증 토스트. [before]: 저장하기 전의 data — 전후를 견주려고.
 * 5초 동안 "되돌리기"(지우기)를 둔다 (docs/design-system "알려 주는 법").
 */
export function useReceipt() {
  const { today, toast, remove } = useData();
  return (before: Data, row: Spending, result: "saved" | "queued" = "saved") => {
    const undo = () => void remove("spendings", [row.id]);
    if (result === "queued") {
      toast(`${num(row.amount)}원 기록을 이 기기에 보관했어요 · 연결되면 자동으로 보내요`, undo, {
        queued: `${num(row.amount)}원 기록을 보냈어요`,
      });
      return;
    }
    const r = remainOf(before, row);
    const text = `${row.memo ? `${row.memo} ` : ""}${num(row.amount)}원 기록했어요 · ${r.who} ${left(r.after)}`;
    toast(text, undo, { body: <ReceiptBody data={before} row={row} today={today} />, key: "receipt" });
  };
}
