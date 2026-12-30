"use client";

import { useState, type ComponentProps } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, Copy } from "lucide-react";
import { Icon } from "./ds/Icon";
import { useData } from "@/lib/store";
import { billSplit } from "@/lib/wedding";
import { nameOf } from "@/lib/calc";
import { Money } from "./ui";
import { Checkbox } from "./ds/Checkbox";
import { MiniCard } from "./pass";
import { PaidAmountSheet } from "./PaidAmountSheet";
import { asking, dueState, dueText, isAutoPay, waiting, type Task } from "./tasks";
import { useMorphFlip } from "./Morph";
import { monthDay, ro, shortDate } from "@/lib/format";
import { accountNumberRun } from "@/lib/payee";
import { Button } from "./ds/Button";
import { Tag } from "./ds/Tag";
import { ListRow } from "./ds/ListRow";

const accountLabelStyle = { minWidth: 0, whiteSpace: "normal", overflowWrap: "anywhere" } as const;

/** link 를 주면 앞 동그라미는 그대로 끝내기, 이름을 누르면 그 화면으로 간다 */
export function TaskRow({ task, expandable = false, home, link }: { task: Task; home?: boolean; expandable?: boolean; link?: ComponentProps<typeof Link> }) {
  const { data, today, toast } = useData();
  const s = data.settings;
  const [open, setOpen] = useState(false);
  // 받는 곳 계좌번호 복사 — 직접 이체할 때 은행 앱에 붙여 넣는다
  const copyPayee = async (number: string) => {
    try {
      await navigator.clipboard.writeText(number);
      toast("계좌번호를 복사했어요");
    } catch {
      toast("이 기기에서는 복사가 안 돼요", undefined, { error: true });
    }
  };
  // 나눠 낸 몫 펼치기는 이 줄만 다시 그리므로 바깥 Morph(체크 카드·월급날)에 바뀐다고 알린다
  const flip = useMorphFlip();
  const [editing, setEditing] = useState(false);
  const [session, setSession] = useState(0);
  // 완료한 납부는 금액을 눌러 실제로 낸 금액을 적는다
  const editable = task.kind === "pay" && task.done && task.item;
  const state = dueState(task.due, today, task.done);
  const auto = isAutoPay(task);
  const label = home && asking(task, today) ? `${task.title} 나갔어요` : `${task.title} 완료`;
  const meta = task.done ? (
    <span className="s">{task.doneBy ? `${nameOf(s, task.doneBy)} 완료` : "완료"}</span>
  ) : waiting(task, today) ? (
    // 아직 월급날 전: 재촉하지 않고 언제 할 일인지만
    <span className="s">{shortDate(task.payday!)} 월급날</span>
  ) : asking(task, today) ? (
    // 자동으로 나가는 돈은 날짜가 지나도 늦은 게 아니라 확인할 일
    <Tag>{shortDate(task.due!)} 나갔나요?</Tag>
  ) : task.early && !task.fronted && state !== "overdue" ? (
    <Tag tone="warning">미리 · {dueText(task.due, today, auto)}</Tag>
  ) : state === "overdue" ? (
    <Tag tone="negative">{dueText(task.due, today, auto)}</Tag>
  ) : state === "soon" ? (
    <Tag tone="warning">{dueText(task.due, today, auto)}</Tag>
  ) : task.due ? (
    <span className="s">{dueText(task.due, today, auto)}</span>
  ) : null;

  const name = home && task.transfer?.to ? (
            <div className="t">{ro(task.to!)} 보내기</div>
          ) : task.kind === "transfer" ? (
            <div className="t flow">
              <span className="acc" style={accountLabelStyle}>{task.from}</span>
              <span className="acc" style={accountLabelStyle}>
                <ArrowRight aria-label="에서" />
                <span>{task.to}</span>
              </span>
            </div>
          ) : (
            // 카드값: 작은 카드 그림이 "카드"를 말하므로 이름만 (읽어 주는 이름은 체크 버튼의 전체 제목)
            <div className="t">
              {task.bill && <MiniCard account={task.bill.card} />}
              {task.bill ? task.bill.card.name : task.title}
            </div>
          );

  return (
    <>
      <ListRow
        className={task.done ? "done" : ""}
        lead={<Checkbox on={task.done} onToggle={task.toggle} label={label} />}
        trail={
          <div className="r">
            {editable ? (
              <button type="button" className="amt-edit" aria-label={`${task.title} 실제로 낸 금액 고치기`} onClick={() => {
                  setSession((n) => n + 1);
                  setEditing(true);
                }}
              >
                <Money value={task.amount} />
              </button>
            ) : task.kind === "event" && !task.amount ? null : (
              <Money value={task.amount} />
            )}
            {!home && <div style={{ marginTop: 2 }}>{meta}</div>}
          </div>
        }
      >
        <div style={{ minWidth: 0 }}>
          {link ? <Link {...link} className="row-open">{name}{home && homeMeta(task, today)}</Link> : <>{name}{home && homeMeta(task, today)}</>}
          {home && task.kind === "transfer" ? <span className="sr-only">{task.from}에서 · {task.sub}</span> : expandable && task.transfer && task.transfer.parts.length > 1 ? (
            <button
              type="button"
              className="s parts-toggle"
              style={{ display: "inline-flex", alignItems: "center", gap: 4, border: 0, background: "none", padding: 0, color: "var(--label-2)", maxWidth: "100%" }}
              aria-expanded={open}
              onClick={() => flip(() => setOpen((v) => !v))}
            >
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{task.sub}</span>
              <Icon icon={ChevronDown} size={14} className="parts-chev" />
            </button>
          ) : (
            // 좁은 폰(320px)에서도 끝까지 읽히게 줄을 바꾼다
            <div className="s wrap">{task.sub}</div>
          )}
          {task.bill && task.bill.dueWedding > 0 && <div className="s wrap">{billSplit(task.amount, task.bill.dueWedding)}</div>}
          {task.payee && (
            <div className="s payee">
              <ArrowRight aria-label="받는 곳" />
              <PayeeText text={task.payee.text} />
              {task.payee.copy && !task.done && (
                <button type="button" className="payee-copy" aria-label={`${task.payee.text} 계좌번호 복사`} onClick={() => void copyPayee(task.payee!.copy!)}>
                  <Icon icon={Copy} />
                  복사
                </button>
              )}
            </div>
          )}
          {task.warn && !task.done && <div className="s warn">{task.warn}</div>}
          {task.drift && <div className="s warn">{task.drift}</div>}
          {task.settleDrift && !home && (
            <Button variant="tinted" size="sm" className="fix-btn" aria-label={`${label}, 바뀐 금액으로 맞추기`} onClick={() => void task.settleDrift!()}>
              바뀐 금액으로 맞췄어요
            </Button>
          )}
        </div>
      </ListRow>
      {open && <TransferParts task={task} />}
      {task.item && task.kind === "pay" && <PaidAmountSheet key={session} open={editing} onOpenChange={setEditing} item={task.item} />}
    </>
  );
}

/** 이체 한 건에 든 항목별 몫 */
export function TransferParts({ task, linked }: { task: Task; linked?: boolean }) {
  const { data } = useData();
  if (!task.transfer) return null;
  return (
    <div className="parts">
      {task.transfer.parts.map((p) => (
        <div className="p" key={p.item.id}>
          <span>
            {linked ? <Link href={`/plan/?item=${encodeURIComponent(p.item.id)}`} aria-label={`${p.item.name} 플랜에서 고치기`}>{p.item.name}</Link> : p.item.name}
            {p.item.payer === "joint" && p.amount !== p.item.amount ? ` (${nameOf(data.settings, task.transfer!.person)} 몫)` : ""}
          </span>
          <Money value={p.amount} />
        </div>
      ))}
    </div>
  );
}

/** 홈의 기한 줄: 알약 대신 글로 "11월 26일 기한 지남" */
function homeMeta(task: Task, today: string) {
  if (!task.due) return null;
  const day = task.due === today ? "오늘" : monthDay(task.due);
  if (asking(task, today)) return <div className="s wrap">{day} 나갔나요?</div>;
  if (task.due < today) return <div className="s wrap overdue">{day} 기한 지남</div>;
  return <div className="s wrap">{task.early ? "미리 · " : ""}{day}{isAutoPay(task) ? "" : "까지"}</div>;
}

/** 받는 곳 글 — 계좌번호 조각은 줄을 바꿔도 끊기지 않게 */
function PayeeText({ text }: { text: string }) {
  const run = accountNumberRun(text);
  if (!run) return <span>{text}</span>;
  const at = text.indexOf(run);
  return (
    <span>
      {text.slice(0, at)}
      <span className="nowrap">{run}</span>
      {text.slice(at + run.length)}
    </span>
  );
}
