"use client";

import { useData } from "@/lib/store";
import { monthRow } from "@/lib/calc";
import { normalize } from "@/lib/arrange";
import { HOME_CARDS, homeRecords } from "@/lib/home";
import { useMatch } from "@/lib/media";
import { FirstRun, MonthHeader } from "@/components/MonthHeader";
import { BudgetCard } from "@/components/BudgetCard";
import { HomeDue, useHomeDue } from "@/components/HomeDue";
import { RecentRecords } from "@/components/HomeRecords";
import { usePrimaryAction, useSheets } from "@/components/Shell";
import { ClosePrompt } from "@/components/ClosePrompt";
import { TogetherCard } from "@/components/TogetherCard";
import { TogetherRecapButton } from "@/components/TogetherRecap";
import { Arrange, Slot } from "@/components/Arrange";
import { WeekStrip, useHomeDay } from "@/components/WeekStrip";
import { useFirstHint } from "@/components/hints";
import { Tag } from "@/components/ds/Tag";

export default function Home() {
  const { data, month, today, cardOrder } = useData();
  const { openSpending, setPaneHost } = useSheets();
  const plan = monthRow(data, month);
  usePrimaryAction("지출 기록", "spending", () => openSpending());
  useFirstHint("arrange", "카드를 꾹 누르면 순서를 옮길 수 있어요", Boolean(plan), true);
  const phone = useMatch("(max-width: 1023px)");
  const livingFirst = !phone || normalize(cardOrder.home, HOME_CARDS)[0] === "living";
  const { day, picked, current, go } = useHomeDay();
  const { recent, above } = homeRecords(data, month, today, day);
  const due = useHomeDue();
  const reviewing = Boolean(due?.reviews.length);
  // 확인할 지출이 있으면 그것부터 — 지난달 마감 안내는 맨 아래로 물린다
  const closeTop = current && !reviewing && <ClosePrompt />;
  const closeEnd = reviewing && <ClosePrompt />;

  if (!plan) {
    return (
      <>
        <MonthHeader />
        {closeTop}
        {reviewing && <div className="slot"><HomeDue due={due!} /></div>}
        <FirstRun key={`start:${month}`} />
        {picked && <div className="slot"><WeekStrip day={day} onPick={go} /></div>}
        {closeEnd}
        {Boolean(data.months.length || data.spendings.length) && <TogetherRecapButton key={month} month={month} />}
      </>
    );
  }

  return (
    <>
      <MonthHeader sub="">{plan.closed_at && <Tag>마감</Tag>}</MonthHeader>
      {!livingFirst && closeTop}
      <Arrange page="home" defaults={HOME_CARDS}>
        <div className="col span-7">
          <Slot k="living">
            <BudgetCard bucket="living" />
            {livingFirst && closeTop}
          </Slot>
          <Slot k="allowance"><BudgetCard bucket="allowance" /></Slot>
          {due && <Slot k="todo"><HomeDue due={due} /></Slot>}
        </div>
        <div className="col span-5">
          <Slot k="today"><WeekStrip day={day} onPick={go} /></Slot>
          <Slot k="recent"><RecentRecords rows={recent} current={current} above={above} /></Slot>
        </div>
        {/* 넓은 화면: 오른쪽 열의 기록을 누르면 이 자리에 상세 판이 열린다 */}
        {!phone && <div className="pane-host" ref={setPaneHost} />}
      </Arrange>
      {closeEnd}
      <TogetherCard key={month} month={month} />
    </>
  );
}
