"use client";

import Link from "next/link";
import { useLayoutEffect, useRef } from "react";
import { Banknote, ReceiptText } from "lucide-react";
import { addMonths, currentMonth, spendingsToReview, sum, type CardBill } from "@/lib/calc";
import { monthLabel } from "@/lib/format";
import { dueRows, reviewAsk, type DueRow } from "@/lib/home";
import { useData } from "@/lib/store";
import type { Spending } from "@/lib/types";
import { CardBillsRow, openBills } from "./BudgetCard";
import { Icon } from "./ds/Icon";
import { ListRow } from "./ds/ListRow";
import { Morph } from "./Morph";
import { TaskRow } from "./TaskRow";
import { asking, byUrgency, dueState, useTasks, waiting, type Task } from "./tasks";
import { Money } from "./ui";

interface Due {
  count: number;
  rows: DueRow<Task>[];
  early: Task[];
  reviews: Spending[];
  bills: CardBill[];
}

/** 홈 '챙길 것'의 내용. 보일 것이 없으면 null — 빈 칸(Slot)도 두지 않게 화면이 먼저 안다 */
export function useHomeDue(): Due | null {
  const { data, month, today, me } = useData();
  const { tasks } = useTasks(month);
  const ahead = useTasks(addMonths(month, 1));
  const current = month === currentMonth(data.settings.cycle_start, today);
  const ready = tasks
    .filter((t) => t.kind !== "card" && !t.done && (t.person === me || t.person === "joint") && !waiting(t, today))
    .sort(byUrgency);
  const early = current ? ahead.paydays.find((g) => g.person === me && g.date === today)?.transfers.filter((t) => !t.done) ?? [] : [];
  const reviews = current ? spendingsToReview(data) : [];
  const bills = openBills(data, month);
  const { count, rows } = dueRows({
    ready,
    overdue: (t) => dueState(t.due, today, false) === "overdue" && !asking(t, today),
    today: (t) => t.due === today || (t.kind === "transfer" && t.payday === today),
    early: early.length,
    reviews: reviews.length,
  });
  return count || bills.length ? { count, rows, early, reviews, bills } : null;
}

/** 직접 할 일만 바탕 있는 묶음에 두고, 저절로 나가는 카드값은 그 아래 한 줄로 떼어 둔다 */
export function HomeDue({ due }: { due: Due }) {
  const { month, setLinkedMonth, upsert, remove, toast } = useData();
  const { count, rows, early, reviews, bills } = due;
  const nextMonth = addMonths(month, 1);
  const complete = async (task: Task) => {
    if (!(await task.toggle())) return false;
    // task.toggle 은 끝내기 전 상태를 쥐고 있어 다시 부르면 또 끝낸다 — 되돌리기는 끝낸 기록을 직접 물린다
    const undo = () => void (task.item ? upsert("month_items", [task.item]) : remove("checks", [task.key]));
    toast(task.kind === "transfer" ? "이체를 완료로 표시했어요" : `${task.title} 완료로 표시했어요`, undo);
    return true;
  };
  return (
    <section aria-labelledby="todo-h">
      <div className="group-head">
        <h2 id="todo-h">{count ? <>챙길 것 <span className="count">{count}<span className="sr-only">건</span></span></> : "결제 예정"}</h2>
        <Link className="aside" href="/check/">체크</Link>
      </div>
      {rows.length > 0 && (
        <Morph className="due-group">
          {rows.map((row) =>
            row.kind === "task" ? (
              <DueTask key={row.task.key} task={{ ...row.task, toggle: () => complete(row.task) }} />
            ) : row.kind === "early" ? (
              <div className="rows" key="early">
                <ListRow href="/check/" onClick={(e) => setLinkedMonth(nextMonth, e.currentTarget.href)}
                  lead={<span className="home-icon"><Icon icon={Banknote} /></span>} trail={<div className="r"><Money value={sum(early, (t) => t.amount)} /></div>}>
                  <div>
                    <div className="t">오늘 월급에서 옮길 돈</div>
                    <div className="s wrap">{monthLabel(nextMonth)} 플랜 · {early.length}건</div>
                  </div>
                </ListRow>
              </div>
            ) : (
              <div className="rows" key="review">
                <ReviewRow reviews={reviews} />
              </div>
            ),
          )}
        </Morph>
      )}
      <CardBillsRow bills={bills} />
    </section>
  );
}

function ReviewRow({ reviews }: { reviews: Spending[] }) {
  const { data } = useData();
  const first = reviews[0];
  const name = first.memo || data.categories.find((c) => c.id === first.category_id)?.name || "지출";
  return (
    <ListRow href="/ledger/all/?review=1&scope=all&from=home" lead={<span className="home-icon review"><Icon icon={ReceiptText} /></span>} trail={<span className="due-ok">확인</span>}>
      <div>
        <div className="t">{name} <Money value={first.amount} /></div>
        <div className="s wrap">{reviewAsk(first.review ?? [])}{reviews.length > 1 && ` · 외 ${reviews.length - 1}건`}</div>
      </div>
    </ListRow>
  );
}

/** 끝낸 줄이 빠지면 초점을 다음 줄로 넘긴다 */
function DueTask({ task }: { task: Task }) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = root.current;
    const section = row?.closest("section");
    return () => {
      if (!section || !row?.contains(document.activeElement)) return;
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body) return;
        const next = section.querySelector<HTMLElement>(".check") ?? section.querySelector<HTMLElement>(".aside");
        (section.isConnected ? next : document.querySelector<HTMLElement>(".home-balance"))?.focus({ preventScroll: true });
      });
    };
  }, [task.key]);
  return <div ref={root} className="rows"><TaskRow task={task} home /></div>;
}
