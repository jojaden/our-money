"use client";

import Link from "next/link";
import { Banknote, CircleCheck } from "lucide-react";
import { Icon } from "@/components/ds/Icon";
import { useData } from "@/lib/store";
import { addMonths, currentMonth, periodProgress, spendingsIn } from "@/lib/calc";
import { monthName } from "@/lib/format";
import { FirstRun, MonthHeader } from "@/components/MonthHeader";
import { Money } from "@/components/ui";
import { EmptyState } from "@/components/ds/EmptyState";
import { asking, byUrgency, dueState, useTasks, waiting } from "@/components/tasks";
import { TaskRow } from "@/components/TaskRow";
import { usePrimaryAction, useSheets } from "@/components/Shell";
import { ClosePrompt } from "@/components/ClosePrompt";
import { TogetherCard } from "@/components/TogetherCard";
import { TogetherRecapButton } from "@/components/TogetherRecap";
import { Morph } from "@/components/Morph";
import { Arrange, Slot } from "@/components/Arrange";
import { useFirstHint } from "@/components/hints";
import { ListRow } from "@/components/ds/ListRow";
import { HomeScene } from "@/components/HomeScene";
import { TodayLedger } from "@/components/TodayLedger";
import { SpendRow } from "@/components/SpendRow";

/**
 * 홈에서 옮길 수 있는 카드와 처음 순서 (폰). 공동 생활비·내 용돈·이번 달 카드값은 맨 위 금액(HomeScene)에서 넘겨 보고 눌러 상세를 연다 —
 * 같은 요약을 아래에 다시 늘어놓지 않는다. 저장된 순서는 남은 카드끼리 그대로 지킨다(Arrange normalize 가 없어진 이름만 뺀다).
 */
const HOME_CARDS = ["today", "todo", "recent"];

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

  const isNow = periodProgress(month, s.cycle_start, today).state === "current";
  const ownOpen = tasks.filter((task) => !task.done && (task.person === me || task.person === "joint"));
  const ready = ownOpen.filter((task) => !waiting(task, today)).sort(byUrgency);
  const overdue = ready.find((task) => dueState(task.due, today, false) === "overdue" && !asking(task, today));
  const paydayTransfer = ready.find((task) => task.kind === "transfer" && task.payday === today);
  // 월급은 가계부 달이 넘어가기 전에 들어올 수 있어요.
  const nextPaydayTransfers = ahead.paydays.find((group) => group.person === me && group.date === today)?.transfers.filter((task) => !task.done) ?? [];
  const showNextPayday = !overdue && !paydayTransfer && nextPaydayTransfers.length > 0;
  const primaryTask = overdue ?? paydayTransfer ?? ready[0];
  const recent = spendingsIn(data, month).slice(0, 4);

  return (
    <>
      <HomeScene />

      <Arrange page="home" defaults={HOME_CARDS}>
        <div className="col span-7">
          {/* "오늘"이 들어 있는 달에서만 — 지난 달·다음 달에는 오늘 기록이 그 달 것이 아니다 */}
          {isNow && (
            <Slot k="today">
              <TodayLedger />
            </Slot>
          )}
        </div>

        <div className="col span-5">
          <Slot k="todo">
            <section className="group flat" aria-labelledby="todo-h">
              <div className="group-head">
                <h2 id="todo-h">내 할 일</h2>
                {ownOpen.length > 0 && <span className="aside">이번 달 {ownOpen.length}건 남았어요</span>}
              </div>
              <Morph className="flat-body" track=":scope > *, .rows > *">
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
              </Morph>
            </section>
          </Slot>

          <Slot k="recent">
            <section className="group flat" aria-labelledby="recent-h">
              <div className="group-head">
                <h2 id="recent-h">최근 기록</h2>
                <Link className="aside" href="/ledger/all/?from=home">
                  전체 보기
                </Link>
              </div>
              <div className="flat-body">
                {recent.length === 0 ? (
                  <EmptyState title={`${monthName(month, currentMonth(data.settings.cycle_start, today))} 기록이 아직 없어요`} body="쓴 돈을 적으면 여기에 최근 것부터 보여요." action="지출 기록하기" onAction={() => openSpending()} />
                ) : (
                  <div className="rows">
                    {recent.map((r) => (
                      <SpendRow key={r.id} r={r} />
                    ))}
                  </div>
                )}
              </div>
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
