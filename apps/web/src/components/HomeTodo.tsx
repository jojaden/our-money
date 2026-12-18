"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Banknote, CircleCheck } from "lucide-react";
import { Icon } from "./ds/Icon";
import { Checkbox } from "./ds/Checkbox";
import { ListRow } from "./ds/ListRow";
import { PersonMark } from "./ds/PersonMark";
import { Money } from "./ui";
import { Morph } from "./Morph";
import { asking, byUrgency, dueState, dueText, isAutoPay, useTasks, waiting, type Task } from "./tasks";
import { useData } from "@/lib/store";
import { addMonths, nameOf } from "@/lib/calc";
import { shortDate } from "@/lib/format";
import { cssTimeMs } from "@/lib/motion";

/** 홈 한 줄의 제목 — 이체는 어디로 옮기는지만 ("현빈 ISA 이체"). 나가는 통장까지는 체크 화면이 보여 준다 */
function shortTitle(t: Task): string {
  return t.kind === "transfer" && t.to ? `${t.to} 이체` : t.title;
}

/**
 * 홈 할 일 한 줄(시안의 간단한 줄): 체크 · 제목 · [사람] 이름 · 기한 · 금액.
 * 체크 화면과 같은 Task·toggle 을 쓴다(상태 공유). 기한의 뜻(지남·곧·나갔나요?·월급날)은 둘째 줄 글자색으로만 남긴다.
 */
function HomeTaskRow({ task, onCheck }: { task: Task; onCheck: () => void }) {
  const { data, today } = useData();
  const s = data.settings;
  const state = dueState(task.due, today, task.done);
  const due = task.done
    ? { text: task.doneBy ? `${nameOf(s, task.doneBy)} 완료` : "완료", tone: "" }
    : waiting(task, today)
      ? { text: `${shortDate(task.payday!)} 월급날`, tone: "" }
      : asking(task, today)
        ? { text: `${shortDate(task.due!)} 나갔나요?`, tone: "warn" }
        : { text: dueText(task.due, today, isAutoPay(task)), tone: state === "overdue" ? "bad" : state === "soon" || task.early ? "warn" : "" };
  const who = task.person === "joint" ? "함께" : nameOf(s, task.person);
  return (
    <ListRow className={`todo-row${task.done ? " done" : ""}`} lead={<Checkbox on={task.done} onToggle={onCheck} label={`${task.title} 완료`} />} trail={task.kind === "event" && !task.amount ? undefined : <Money className="todo-amt" value={task.amount} />}>
      <div style={{ minWidth: 0 }}>
        <div className="t">{shortTitle(task)}</div>
        <div className="s who-line">
          <PersonMark owner={task.person} size={16} />
          <span>{who}</span>
          {due.text && <span className={due.tone ? `due ${due.tone}` : "due"}>· {due.text}</span>}
        </div>
      </div>
    </ListRow>
  );
}

/**
 * 홈 "내 할 일" — 지금 가장 급한 한 건. 체크하면 저장은 바로 보내고(toggle 한 번),
 * 그 줄은 레몬 채움과 체크 선(dur-pop)을 다 보일 때까지 그 자리에 남았다가 Morph 로 빠지고 다음 건이 아래에서 떠오른다.
 * 남은 건수는 저장과 함께 한 번만 바뀐다. 실패하면 store 가 되돌려 그 줄이 다시 남은 일로 돌아온다.
 */
export function HomeTodo() {
  const { month, today, me, setMonth } = useData();
  const { tasks } = useTasks(month);
  const nextMonth = addMonths(month, 1);
  const ahead = useTasks(nextMonth);
  const ownOpen = tasks.filter((task) => !task.done && (task.person === me || task.person === "joint"));
  const ready = ownOpen.filter((task) => !waiting(task, today)).sort(byUrgency);
  const overdue = ready.find((task) => dueState(task.due, today, false) === "overdue" && !asking(task, today));
  const paydayTransfer = ready.find((task) => task.kind === "transfer" && task.payday === today);
  // 월급은 가계부 달이 넘어가기 전에 들어올 수 있어요.
  const nextPaydayTransfers = ahead.paydays.find((group) => group.person === me && group.date === today)?.transfers.filter((task) => !task.done) ?? [];
  const showNextPayday = !overdue && !paydayTransfer && nextPaydayTransfers.length > 0;
  const primaryTask = overdue ?? paydayTransfer ?? ready[0];

  // 방금 끝낸 줄 — 체크 효과가 끝날 때까지 이 줄을 보여 준다
  const [held, setHeld] = useState<string | null>(null);
  const timer = useRef(0);
  const heldTask = held ? tasks.find((t) => t.key === held) : undefined;
  // 저장 실패로 되돌려졌거나(끝나지 않음) 그 일이 없어졌으면 붙잡지 않는다
  const holding = Boolean(heldTask?.done);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const check = (task: Task) => {
    window.clearTimeout(timer.current);
    if (task.done) {
      // 남아 있는 동안 다시 누르면 취소 — 그 자리에서 원래 상태로
      setHeld(null);
      task.toggle();
      return;
    }
    task.toggle();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setHeld(task.key);
    const pop = cssTimeMs(getComputedStyle(document.documentElement).getPropertyValue("--dur-pop"), 560);
    timer.current = window.setTimeout(() => setHeld(null), pop + 60);
  };

  const shown = holding ? heldTask! : primaryTask;
  const left = ownOpen.length;
  return (
    <section className="group flat" aria-labelledby="todo-h">
      <div className="group-head">
        <h2 id="todo-h">내 할 일</h2>
        {left > 0 && (
          <Link className="aside" href="/check">
            {left}건 남음
          </Link>
        )}
      </div>
      <Morph className="flat-body" track=":scope > *, .rows > *">
        {showNextPayday && !holding ? (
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
        ) : shown ? (
          <div className="rows">
            <HomeTaskRow key={shown.key} task={shown} onCheck={() => check(shown)} />
          </div>
        ) : (
          <p className="done-line">
            {left === 0 && <Icon icon={CircleCheck} />}
            <span>{left > 0 ? "월급날에 옮길 돈이 있어요" : "이번 달에 남은 내 할 일이 없어요"}</span>
          </p>
        )}
      </Morph>
    </section>
  );
}
