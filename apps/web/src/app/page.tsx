"use client";

import Link from "next/link";
import { useData } from "@/lib/store";
import { currentMonth, periodProgress, spendingsIn } from "@/lib/calc";
import { monthName } from "@/lib/format";
import { FirstRun, MonthHeader } from "@/components/MonthHeader";
import { EmptyState } from "@/components/ds/EmptyState";
import { useTasks } from "@/components/tasks";
import { usePrimaryAction, useSheets } from "@/components/Shell";
import { ClosePrompt } from "@/components/ClosePrompt";
import { TogetherCard } from "@/components/TogetherCard";
import { HomeAlert } from "@/components/HomeAlert";
import { Morph } from "@/components/Morph";
import { Arrange, Slot } from "@/components/Arrange";
import { useFirstHint } from "@/components/hints";
import { HomeScene } from "@/components/HomeScene";
import { TodayLedger } from "@/components/TodayLedger";
import { SpendRow } from "@/components/SpendRow";
import { HomeTodo } from "@/components/HomeTodo";

/**
 * 홈에서 옮길 수 있는 카드와 처음 순서 (폰). 공동 생활비·내 용돈·이번 달 카드값은 맨 위 금액(HomeScene)에서 넘겨 보고 눌러 상세를 연다 —
 * 같은 요약을 아래에 다시 늘어놓지 않는다. 저장된 순서는 남은 카드끼리 그대로 지킨다(Arrange normalize 가 없어진 이름만 뺀다).
 */
const HOME_CARDS = ["today", "todo", "recent"];

export default function Home() {
  const { data, month, today } = useData();
  const { started } = useTasks(month);
  const { openSpending } = useSheets();
  usePrimaryAction("지출 기록", "spending", () => openSpending());
  useFirstHint("arrange", "카드를 꾹 누르면 순서를 옮길 수 있어요", started, true);
  const s = data.settings;

  if (!started) {
    return (
      <>
        <MonthHeader />
        <Morph track=":scope > *">
          <HomeAlert />
        </Morph>
        <FirstRun />
      </>
    );
  }

  const isNow = periodProgress(month, s.cycle_start, today).state === "current";
  const recent = spendingsIn(data, month).slice(0, 4);

  return (
    <>
      <HomeScene />
      {/* 집 바로 아래 알림 한 장 — 마지막 건을 닫으면 Morph 가 빈자리를 아래 내용으로 메운다 */}
      <Morph className="home-alert-slot" track=":scope > *">
        <HomeAlert />
      </Morph>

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
            <HomeTodo />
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
