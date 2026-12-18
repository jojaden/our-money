"use client";

import Link from "next/link";
import { Banknote, CircleCheck } from "lucide-react";
import { Icon } from "@/components/ds/Icon";
import { useData } from "@/lib/store";
import type { Spending } from "@/lib/types";
import { addMonths, allowanceStatus, cardBills, currentMonth, livingStatus, nameOf, spendingsIn } from "@/lib/calc";
import { PAY_KIND_LABEL } from "@/lib/types";
import { monthName, shortDate } from "@/lib/format";
import { FirstRun, MonthHeader } from "@/components/MonthHeader";
import { CategoryIcon, Money } from "@/components/ui";
import { EmptyState } from "@/components/ds/EmptyState";
import { spendingVisual } from "@/lib/categories";
import { isFresh } from "@/lib/fresh";
import { BudgetCard } from "@/components/BudgetCard";
import { asking, byUrgency, dueState, useTasks, waiting } from "@/components/tasks";
import { TaskRow } from "@/components/TaskRow";
import { MiniCard } from "@/components/pass";
import { usePrimaryAction, useSheets } from "@/components/Shell";
import { ClosePrompt } from "@/components/ClosePrompt";
import { TogetherCard } from "@/components/TogetherCard";
import { TogetherRecapButton } from "@/components/TogetherRecap";
import { Morph } from "@/components/Morph";
import { Arrange, Slot } from "@/components/Arrange";
import { useFirstHint } from "@/components/hints";
import { Tag } from "@/components/ds/Tag";
import { Card } from "@/components/ds/Card";
import { ListRow } from "@/components/ds/ListRow";

/** 홈에서 옮길 수 있는 카드와 처음 순서 (폰) */
const HOME_CARDS = ["living", "todo", "allowance", "cards", "recent"];

export default function Home() {
  const { data, month, today, me, setMonth } = useData();
  const { tasks, started } = useTasks(month);
  const nextMonth = addMonths(month, 1);
  const ahead = useTasks(nextMonth);
  const { openSpending } = useSheets();
  usePrimaryAction("지출 기록", "spending", () => openSpending());
  useFirstHint("arrange", "카드를 꾹 누르면 순서를 옮길 수 있어요", started, true);
  const s = data.settings;

  if (!started) {
    return (
      <>
        <MonthHeader />
        <FirstRun />
        {Boolean(data.months.length || data.spendings.length) && <TogetherRecapButton key={month} month={month} />}
      </>
    );
  }

  const living = livingStatus(data, month, today);
  const allowance = allowanceStatus(data, month, me, today);
  const ownOpen = tasks.filter((task) => !task.done && (task.person === me || task.person === "joint"));
  const ready = ownOpen.filter((task) => !waiting(task, today)).sort(byUrgency);
  const overdue = ready.find((task) => dueState(task.due, today, false) === "overdue" && !asking(task, today));
  const paydayTransfer = ready.find((task) => task.kind === "transfer" && task.payday === today);
  // 월급은 가계부 달이 넘어가기 전에 들어올 수 있어요.
  const nextPaydayTransfers = ahead.paydays.find((group) => group.person === me && group.date === today)?.transfers.filter((task) => !task.done) ?? [];
  const showNextPayday = !overdue && !paydayTransfer && nextPaydayTransfers.length > 0;
  const primaryTask = overdue ?? paydayTransfer ?? ready[0];
  const bills = cardBills(data, month).filter((b) => b.dueAmount > 0 || b.usingAmount > 0);
  const recent = spendingsIn(data, month).slice(0, 4);
  const catName = (id: string | null, owner: Spending["owner"] = "joint") =>
    data.categories.find((c) => c.id === id)?.name ?? (owner === "joint" ? "미분류" : `${nameOf(s, owner)} 용돈`);
  const accName = (id: string | null) => data.accounts.find((a) => a.id === id)?.name;

  return (
    <>
      <MonthHeader />

      <Arrange page="home" defaults={HOME_CARDS}>
        <div className="col span-7">
          <Slot k="living">
            <BudgetCard id="living-h" bucket="living" title="공동 생활비" status={living} link={{ href: "/ledger", label: "가계부" }} />
          </Slot>

          <Slot k="allowance">
            <BudgetCard
              id="allow-h"
              bucket="allowance"
              compact
              title={`${nameOf(s, me)} 용돈`}
              status={allowance}
              link={{ href: "/plan", label: "플랜" }}
              empty={<>플랜에 {nameOf(s, me)} 용돈 항목이 없어요. 플랜 → 용돈 추가에서 금액을 정하면 내 지출이 여기서 빠져요.</>}
            />
          </Slot>

          <Slot k="cards">
            <section className="group" aria-labelledby="cards-h">
              <div className="group-head">
                <h2 id="cards-h">카드값</h2>
                <span className="aside">이번 달 결제 · 다음 달 예정</span>
              </div>
              <Card>
                {bills.length === 0 ? (
                  <p className="empty">이번 달에 결제할 카드값이 없어요.</p>
                ) : (
                  <div className="rows">
                    {bills.map((b) => (
                      <ListRow
                        key={b.card.id}
                        lead={<MiniCard account={b.card} />}
                        trail={
                          <div className="r">
                            <Money value={b.dueAmount} />
                            <div className="s">
                              {/* 이용기간 카드는 기간이 이미 끝났을 수 있어 '쓰는 중'이 아니라 다음 결제분 */}
                              {b.usage ? "다음 결제" : "쓰는 중"} <Money value={b.usingAmount} />
                            </div>
                          </div>
                        }
                      >
                        <div style={{ minWidth: 0 }}>
                          <div className="t">{b.card.name}</div>
                          <div className="s">
                            {b.dueDate ? `${Number(b.dueDate.slice(5, 7))}/${Number(b.dueDate.slice(8))} 결제` : "결제일 미지정"}
                            {b.usage ? ` · ${shortDate(b.usage.start)}~${shortDate(b.usage.last)} 사용분` : b.billing ? ` · ${b.billing.name}` : ""}
                          </div>
                        </div>
                      </ListRow>
                    ))}
                  </div>
                )}
              </Card>
            </section>
          </Slot>
        </div>

        <div className="col span-5">
          <Slot k="todo">
            <section className="group" aria-labelledby="todo-h">
              <div className="group-head">
                <h2 id="todo-h">내 할 일</h2>
                {ownOpen.length > 0 && <span className="aside">이번 달 {ownOpen.length}건 남았어요</span>}
              </div>
              <Card as={Morph} track=":scope > *, .rows > *">
                {showNextPayday ? (
                  <ListRow
                    href="/check"
                    onClick={() => setMonth(nextMonth)}
                    lead={<Icon icon={Banknote} />}
                    trail={<div className="r"><Money value={nextPaydayTransfers.reduce((sum, task) => sum + task.amount, 0)} /></div>}
                  >
                    <div>
                      <div className="t">오늘 월급에서 옮길 돈</div>
                      <div className="s">{Number(nextMonth.slice(5))}월 플랜 · {nextPaydayTransfers.length}건</div>
                    </div>
                  </ListRow>
                ) : primaryTask ? (
                  <div className="rows">
                    <TaskRow key={primaryTask.key} task={primaryTask} />
                  </div>
                ) : (
                  <p className="done-line">
                    {ownOpen.length === 0 && <Icon icon={CircleCheck} />}
                    <span>{ownOpen.length > 0 ? "월급날에 옮길 돈이 있어요" : "이번 달에 남은 내 할 일이 없어요"}</span>
                  </p>
                )}
                <Link className="more-row" href="/check">
                  전체 할 일 보기
                </Link>
              </Card>
            </section>
          </Slot>

          <Slot k="recent">
            <section className="group" aria-labelledby="recent-h">
              <div className="group-head">
                <h2 id="recent-h">최근 기록</h2>
                <Link className="aside" href="/ledger/all/?from=home">
                  전체 보기
                </Link>
              </div>
              <Card>
                {recent.length === 0 ? (
                  <EmptyState title={`${monthName(month, currentMonth(data.settings.cycle_start, today))} 기록이 아직 없어요`} body="쓴 돈을 적으면 여기에 최근 것부터 보여요." action="지출 기록하기" onAction={() => openSpending()} />
                ) : (
                  <div className="rows">
                    {recent.map((r) => (
                      <ListRow
                        key={r.id}
                        onClick={() => openSpending(r)}
                        className={isFresh(r) ? "fresh" : ""}
                        lead={<CategoryIcon visual={spendingVisual(data, r)} />}
                        trail={
                          <div className="r">
                            <Money value={-r.amount} />
                            {r.review?.length ? (
                              <div style={{ marginTop: 2 }}>
                                <Tag tone="warning">확인 필요</Tag>
                              </div>
                            ) : (
                              <div className="s">{Number(r.date.slice(5, 7))}/{Number(r.date.slice(8))}</div>
                            )}
                          </div>
                        }
                      >
                        <div style={{ minWidth: 0 }}>
                          <div className="t">{r.memo || catName(r.category_id, r.owner)}</div>
                          <div className="s">
                            {catName(r.category_id, r.owner)} · {PAY_KIND_LABEL[r.pay_kind]}
                            {accName(r.account_id) && r.pay_kind === "card" ? ` · ${accName(r.account_id)}` : ""}
                            {r.inst ? ` · 할부 ${r.inst.no}/${r.inst.of}` : ""}
                          </div>
                        </div>
                      </ListRow>
                    ))}
                  </div>
                )}
              </Card>
            </section>
          </Slot>
        </div>
      </Arrange>
      <div style={{ marginTop: "var(--layout-section-gap)" }}>
        <Morph track=":scope > *">
          <ClosePrompt />
        </Morph>
        <TogetherCard key={month} month={month} />
      </div>
    </>
  );
}
