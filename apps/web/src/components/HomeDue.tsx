"use client";

import Link from "next/link";
import { useLayoutEffect, useRef } from "react";
import { Banknote, ReceiptText } from "lucide-react";
import { addMonths, currentMonth, spendingsToReview, sum, type CardBill } from "@/lib/calc";
import { monthLabel, num } from "@/lib/format";
import { dueRows, reviewAsk, reviewValues, type DueRow } from "@/lib/home";
import { upsertOp } from "@/lib/repo";
import { useData } from "@/lib/store";
import type { Spending } from "@/lib/types";
import { CardBillsRow, openBills } from "./BudgetCard";
import { Icon } from "./ds/Icon";
import { ListRow } from "./ds/ListRow";
import { Morph } from "./Morph";
import { useSheets } from "./Shell";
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
        <h2 id="todo-h">{count ? <>챙길 것 <span className="count">{count}<span className="sr-only">건</span></span></> : "카드값"}</h2>
        <Link className="aside" href="/check/">체크</Link>
      </div>
      {rows.length > 0 && (
        <Morph className="due-group">
          {rows.map((row) =>
            row.kind === "task" ? (
              <DueItem key={row.task.key}>
                <TaskRow task={{ ...row.task, toggle: () => complete(row.task) }} home />
              </DueItem>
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
              <DueItem key={`review:${reviews[0].id}`}>
                <ReviewRow reviews={reviews} />
              </DueItem>
            ),
          )}
        </Morph>
      )}
      <CardBillsRow bills={bills} />
    </section>
  );
}

/** 확인 버튼 뒤에 이만큼은 본문의 누름을 받지 않는다 (ms) */
const CONFIRM_GAP = 600;

/** 확인하면 다음 줄이나 지난달 마감 안내가 누른 자리와 초점에 바로 온다 — 두 번 누른 둘째가 그것을 누르지 않게 */
function holdSecondTap() {
  const hold = (event: MouseEvent) => {
    if (!(event.target as Element).closest(".canvas")) return; // 토스트의 되돌리기는 바로 눌려야 한다
    event.preventDefault();
    event.stopPropagation();
  };
  document.addEventListener("click", hold, true);
  window.setTimeout(() => document.removeEventListener("click", hold, true), CONFIRM_GAP);
}

function ReviewRow({ reviews }: { reviews: Spending[] }) {
  const { data, batchResult, upsert, latest, toast } = useData();
  const { openSpending } = useSheets();
  const first = reviews[0];
  const review = first.review ?? [];
  const name = first.memo || data.categories.find((c) => c.id === first.category_id)?.name || "지출";
  const values = reviewValues(data, first);
  const lead = <span className="home-icon review"><Icon icon={ReceiptText} /></span>;
  const body = (
    <div>
      <div className="t">{name} <Money value={first.amount} /></div>
      <div className="s wrap">{values ? `${values.join(" · ")} 맞나요?` : reviewAsk(review)}{reviews.length > 1 && ` · 외 ${reviews.length - 1}건`}</div>
    </div>
  );
  // 취소·중복은 여러 건을 견줘 지울 수도 있어 목록으로 보낸다
  if (review.includes("canceled") || review.includes("duplicate")) {
    return <ListRow href="/ledger/all/?review=1&scope=all&from=home" lead={lead} trail={<span className="due-ok">확인</span>}>{body}</ListRow>;
  }

  const open = (el: HTMLElement) => {
    el.focus({ preventScroll: true });
    openSpending(first);
  };
  const confirm = async (el: HTMLElement) => {
    if (!values) return open(el);
    holdSecondTap();
    el.focus({ preventScroll: true });
    // 읽은 rev 를 그대로 보낸다 — 그사이 다른 폰이 고쳤으면 저장소가 다시 읽고 알린다
    const result = await batchResult([upsertOp("spendings", [{ ...first, review: [] }])]);
    if (result === "rejected" || result === "conflict") return;
    // 되돌리기는 지금 줄에서 확인 표시만 되살린다 — 그사이 고친 다른 값은 덮지 않는다
    const undo = () => {
      const now = latest()?.spendings.find((x) => x.id === first.id);
      if (now) void upsert("spendings", [{ ...now, review: first.review }]);
    };
    if (result === "queued") toast("확인을 이 기기에 보관했어요 · 연결되면 자동으로 보내요", undo, { queued: "확인을 보냈어요" });
    else toast(`${name} ${num(first.amount)}원 확인했어요`, undo);
  };
  return (
    <div className="due-review">
      <ListRow onClick={(e) => open(e.currentTarget)} lead={lead}>{body}</ListRow>
      <button type="button" className="due-confirm" aria-label={`${name} ${num(first.amount)}원 확인`} onClick={(e) => void confirm(e.currentTarget)}>
        <span className="due-ok">확인</span>
      </button>
    </div>
  );
}

/** 처리한 줄이 빠지면 초점을 그 자리의 다음 줄로 넘긴다 */
function DueItem({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = root.current;
    const section = row?.closest("section");
    return () => {
      if (!section || !row?.contains(document.activeElement)) return;
      // 빠지는 중인 줄(Morph 가 잠깐 남기는 inert 사본)은 세지 않는다
      const items = () => [...section.querySelectorAll<HTMLElement>(".due-group > .rows:not([inert])")];
      const at = items().indexOf(row);
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body) return;
        const left = items();
        const next = (left[at] ?? left.at(-1))?.querySelector<HTMLElement>(".check, button.row, a.row") ?? section.querySelector<HTMLElement>(".aside");
        (section.isConnected ? next : document.querySelector<HTMLElement>(".home-balance"))?.focus({ preventScroll: true });
      });
    };
  }, []);
  return <div ref={root} className="rows">{children}</div>;
}
