"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, CreditCard, PiggyBank } from "lucide-react";
import { autoTitle, autoWhy, isMore, sendTitle, sendWhen, sendWhy } from "@/lib/check";
import { useData } from "@/lib/store";
import { billSplit } from "@/lib/wedding";
import { Button } from "./ds/Button";
import { Checkbox } from "./ds/Checkbox";
import { Icon } from "./ds/Icon";
import { ListRow } from "./ds/ListRow";
import { buttonClasses } from "./ds/logic";
import { PersonMark } from "./ds/PersonMark";
import { useMorphFlip } from "./Morph";
import { TransferParts } from "./TaskRow";
import type { RouteFix, Task } from "./tasks";
import { Money } from "./ui";

type Finish = (t: Task) => Promise<boolean>;

/** 옮길 곳을 모르는 이체를 그 자리에서 정한다. 남의 항목을 대신 낼 때는 항목이 아니라 주인의 월급통장을 정해야 한다 */
function FixRoute({ task, fix }: { task: Task; fix: RouteFix }) {
  const t = task.transfer;
  if (!t || t.to !== null) return null;
  if (t.viaSalaryOf) {
    const who = t.viaSalaryOf;
    return (
      <Button variant="tinted" size="sm" className="fix-btn" onClick={() => fix.salary(who)}>
        월급통장 정하기
      </Button>
    );
  }
  const items = [...new Map(t.parts.map((p) => [p.item.id, p.item])).values()];
  // 같은 항목·카드가 이미 체크한 줄에도 있으면 그 체크가 흐트러지니 플랜에서 고치게 둔다
  if (fix.locked(items)) {
    return (
      <Link href="/plan/" className={buttonClasses({ variant: "tinted", size: "sm", className: "fix-btn" })}>
        플랜에서 정하기
      </Link>
    );
  }
  return (
    <Button variant="tinted" size="sm" className="fix-btn" aria-label={`${items.map((i) => i.name).join(", ")} 어디서 나가는지 정하기`} onClick={() => fix.open(items, t.person)}>
      통장 정하기
    </Button>
  );
}

/** 왜 보내는지 — 여러 항목이 든 이체는 눌러서 항목별 몫을 편다 */
function Why({ task, text, mark }: { task: Task; text: string; mark?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const flip = useMorphFlip();
  const parts = isMore(task) ? 0 : task.transfer?.parts.length ?? 0;
  if (parts < 2) return <div className="s wrap">{mark}{text}</div>;
  return (
    <>
      <button type="button" className="s ck-why" aria-expanded={open} onClick={() => flip(() => setOpen((v) => !v))}>
        <span>{mark}{text}</span>
        <Icon icon={ChevronDown} size={14} className="parts-chev" />
      </button>
      {open && <TransferParts task={task} linked />}
    </>
  );
}

/** 정산과 카드값은 어떤 기록이 모인 금액인지 열어 볼 수 있다 */
function Records({ task }: { task: Task }) {
  const query = task.settlement ? "settle=1" : task.bill ? `card=${encodeURIComponent(task.bill.card.id)}` : null;
  if (!query) return null;
  return <Link className="ck-records" href={`/ledger/all/?${query}&from=check`}>{task.bill ? "쓴 내역 보기" : "들어간 기록 보기"}</Link>;
}

/** 지금 보낼 것 하나를 크게 */
export function SendCard({ task, label, fix, finish }: { task: Task; label: string; fix: RouteFix; finish: Finish }) {
  const { data, today } = useData();
  const when = sendWhen(task, today);
  const title = sendTitle(task, data, today);
  return (
    <div className="ck-now" data-task={task.key}>
      <div className="ck-now-top">
        <span>{label}</span>
        {when.text && <span className={when.late ? "late" : undefined}>{when.text}</span>}
      </div>
      <h3>{title}</h3>
      <p className="ck-now-amt"><Money value={task.amount} /></p>
      <Why task={task} text={sendWhy(task, data, true)} />
      <Records task={task} />
      <FixRoute task={task} fix={fix} />
      <Button size="lg" block className="ck-send" aria-label={`${title} 완료, ${task.pull ? "꺼냈어요" : "보냈어요"}`} onClick={() => finish(task)}>
        {task.pull ? "꺼냈어요" : "보냈어요"}
      </Button>
    </div>
  );
}

/** 보낼 것 한 줄. lead 를 주면(상대 것) 체크 대신 그것을 앞에 둔다 */
export function SendRow({ task, fix, finish, who, lead }: { task: Task; fix: RouteFix; finish: Finish; who?: string; lead?: ReactNode }) {
  const { data, today } = useData();
  const when = sendWhen(task, today);
  const title = sendTitle(task, data, today);
  const why = [who, sendWhy(task, data, false)].filter(Boolean).join(" · ");
  return (
    <div className="hold" data-task={task.key}>
      <ListRow lead={lead ?? <Checkbox on={false} onToggle={() => void finish(task)} label={`${title} 완료`} />} trail={<div className="r"><Money value={task.amount} /></div>}>
        <div>
          <div className="t">{title}</div>
          <Why task={task} text={why} />
          <Records task={task} />
          {when.text && !isMore(task) && <div className={`s wrap${when.late ? " late" : ""}`}>{when.text}</div>}
          <FixRoute task={task} fix={fix} />
        </div>
      </ListRow>
    </div>
  );
}

const autoIcon = (t: Task) => (t.kind === "card" ? CreditCard : PiggyBank);

/** 저절로 나가는 날이 지난 것 — 나갔는지 묻는다 */
export function AskRow({ task, finish, notYet }: { task: Task; finish: Finish; notYet: () => void }) {
  const { data, today } = useData();
  const title = autoTitle(task);
  return (
    <div className="hold" data-task={task.key}>
      <ListRow lead={<span className="ck-lead"><Icon icon={autoIcon(task)} /></span>} trail={<div className="r"><Money value={task.amount} /></div>}>
        <div>
          <div className="t">{title}</div>
          <div className="s wrap">{autoWhy(task, data, today)}</div>
          {task.bill && task.bill.dueWedding > 0 && <div className="s wrap">{billSplit(task.amount, task.bill.dueWedding)}</div>}
          <Records task={task} />
        </div>
      </ListRow>
      <div className="ck-ask">
        <Button variant="gray" aria-label={`${title} 아직이요`} onClick={notYet}>아직이요</Button>
        <Button variant="tinted" aria-label={`${title} 나갔어요`} onClick={() => finish(task)}>나갔어요</Button>
      </div>
    </div>
  );
}

/** 저절로 나갈 것 — 미리 확인했으면 체크할 수 있다 */
export function AutoRow({ task, finish }: { task: Task; finish: Finish }) {
  const { data, today } = useData();
  const title = autoTitle(task);
  return (
    <div className="hold" data-task={task.key}>
      <ListRow lead={<Checkbox on={false} onToggle={() => void finish(task)} label={`${title} 나갔어요`} />} trail={<div className="r"><Money value={task.amount} /></div>}>
        <div>
          <div className="t">{title}</div>
          <div className="s wrap">{autoWhy(task, data, today)}</div>
          {task.bill && task.bill.dueWedding > 0 && <div className="s wrap">{billSplit(task.amount, task.bill.dueWedding)}</div>}
          <Records task={task} />
        </div>
      </ListRow>
    </div>
  );
}

/** 달력에서 만든 할 일 */
export function TodoRow({ task, finish }: { task: Task; finish: Finish }) {
  return (
    <div className="hold" data-task={task.key}>
      <ListRow lead={<Checkbox on={false} onToggle={() => void finish(task)} label={`${task.title} 완료`} />} trail={task.amount ? <div className="r"><Money value={task.amount} /></div> : undefined}>
        <div>
          <div className="t">{task.title}</div>
          <div className="s wrap">{task.sub}</div>
        </div>
      </ListRow>
    </div>
  );
}

export const personLead = (person: Task["person"]) => <span className="ck-lead"><PersonMark owner={person} size={24} /></span>;
