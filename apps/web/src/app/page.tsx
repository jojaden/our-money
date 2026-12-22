"use client";

import Link from "next/link";
import { useLayoutEffect, useRef } from "react";
import { Banknote, ChevronRight, CircleCheck, ReceiptText } from "lucide-react";
import { useData } from "@/lib/store";
import { addMonths, currentMonth, monthRow, sum } from "@/lib/calc";
import { monthLabel, monthName } from "@/lib/format";
import { normalize } from "@/lib/arrange";
import { HOME_CARDS, homeRecords } from "@/lib/home";
import { useMatch } from "@/lib/media";
import { FirstRun, MonthHeader } from "@/components/MonthHeader";
import { Money } from "@/components/ui";
import { BudgetCard, CardBills } from "@/components/BudgetCard";
import { RecentRecords, TodayRecords } from "@/components/HomeRecords";
import { asking, byUrgency, dueState, useTasks, waiting, type Task } from "@/components/tasks";
import { TaskRow } from "@/components/TaskRow";
import { usePrimaryAction, useSheets } from "@/components/Shell";
import { ClosePrompt } from "@/components/ClosePrompt";
import { TogetherCard } from "@/components/TogetherCard";
import { TogetherRecapButton } from "@/components/TogetherRecap";
import { Morph } from "@/components/Morph";
import { Arrange, Slot } from "@/components/Arrange";
import { useFirstHint } from "@/components/hints";
import { Icon } from "@/components/ds/Icon";
import { ListRow } from "@/components/ds/ListRow";
import { Tag } from "@/components/ds/Tag";

export default function Home() {
  const { data, month, today, cardOrder } = useData();
  const { openSpending } = useSheets();
  const plan = monthRow(data, month);
  usePrimaryAction("지출 기록", "spending", () => openSpending());
  useFirstHint("arrange", "카드를 꾹 누르면 순서를 옮길 수 있어요", Boolean(plan), true);
  const phone = useMatch("(max-width: 1023px)");
  const livingFirst = !phone || normalize(cardOrder.home, HOME_CARDS)[0] === "living";
  const { daily, recent, current } = homeRecords(data, month, today);
  const count = current ? data.spendings.filter((x) => x.review?.length).length : 0;
  const notice = current && (count ? (
    <Link className="home-review" href="/ledger/all/?review=1&scope=all&from=home">
      <span className="home-icon"><Icon icon={ReceiptText} /></span>
      <span>확인할 지출 {count}건<small>전체 기간 · 결제 알림으로 기록</small></span>
      <Icon icon={ChevronRight} size={16} />
    </Link>
  ) : <ClosePrompt />);
  const closing = count > 0 && <ClosePrompt />;

  if (!plan) {
    return (
      <>
        <MonthHeader />
        {notice}
        <FirstRun key={`start:${month}`} />
        {closing}
        {Boolean(data.months.length || data.spendings.length) && <TogetherRecapButton key={month} month={month} />}
      </>
    );
  }

  return (
    <>
      <MonthHeader sub="">{plan.closed_at && <Tag>마감</Tag>}</MonthHeader>
      {!livingFirst && notice}
      <Arrange page="home" defaults={HOME_CARDS}>
        <div className="col span-7">
          <Slot k="living">
            <BudgetCard bucket="living" />
            {livingFirst && notice}
          </Slot>
          <Slot k="allowance"><BudgetCard bucket="allowance" /></Slot>
          <Slot k="cards"><CardBills /></Slot>
        </div>
        <div className="col span-5">
          <Slot k="todo"><HomeTask /></Slot>
          {current && <Slot k="today"><TodayRecords rows={daily} /></Slot>}
          <Slot k="recent"><RecentRecords rows={recent} current={current} /></Slot>
        </div>
      </Arrange>
      {closing}
      <TogetherCard key={month} month={month} />
    </>
  );
}

function HomeTask() {
  const { data, month, today, me, setLinkedMonth } = useData();
  const { tasks } = useTasks(month);
  const nextMonth = addMonths(month, 1);
  const ahead = useTasks(nextMonth);
  const current = currentMonth(data.settings.cycle_start, today);
  const which = monthName(month, current);
  const ownOpen = tasks.filter((task) => !task.done && (task.person === me || task.person === "joint"));
  const ready = ownOpen.filter((task) => !waiting(task, today)).sort(byUrgency);
  const overdue = ready.find((task) => dueState(task.due, today, false) === "overdue" && !asking(task, today));
  const paydayTransfer = ready.find((task) => task.kind === "transfer" && task.payday === today);
  const early = month === current && !overdue && !paydayTransfer
    ? ahead.paydays.find((group) => group.person === me && group.date === today)?.transfers.filter((t) => !t.done) ?? []
    : [];
  const primary = overdue ?? paydayTransfer ?? ready[0];
  return (
    <section aria-labelledby="todo-h">
      <div className="group-head">
        <h2 id="todo-h"><Link href="/check/">내 할 일</Link></h2>
        <Link className="aside" href="/check/" aria-label={`전체 할 일 보기 · ${which} ${ownOpen.length}건`}>
          {ownOpen.length ? `${which} ${ownOpen.length}건` : "전체"}
        </Link>
      </div>
      <Morph className="rows">
        {early.length ? (
          <ListRow href="/check/" onClick={(e) => setLinkedMonth(nextMonth, e.currentTarget.href)}
            lead={<Icon icon={Banknote} />} trail={<div className="r"><Money value={sum(early, (task) => task.amount)} /></div>}>
            <div>
              <div className="t">오늘 월급에서 옮길 돈</div>
              <div className="s">{monthLabel(nextMonth)} 플랜 · {early.length}건</div>
            </div>
          </ListRow>
        ) : primary ? <PrimaryTask key={primary.key} task={primary} /> : (
          <p className="done-line">
            {!ownOpen.length && <Icon icon={CircleCheck} />}
            <span>{ownOpen.length ? "월급날에 옮길 돈이 있어요" : `${which}에 남은 내 할 일이 없어요`}</span>
          </p>
        )}
      </Morph>
    </section>
  );
}

function PrimaryTask({ task }: { task: Task }) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = root.current;
    const section = row?.closest("section");
    return () => {
      if (!section || !row?.contains(document.activeElement)) return;
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) (section.querySelector<HTMLElement>(".check, .rows a") ?? section.querySelector<HTMLElement>(".aside"))?.focus();
      });
    };
  }, [task.key]);
  return <div ref={root} className="rows"><TaskRow task={task} home /></div>;
}
