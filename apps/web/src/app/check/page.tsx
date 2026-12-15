"use client";

import Link from "next/link";
import { upsertOp } from "@/lib/repo";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BellRing, Check, ChevronDown, ChevronRight, CircleCheck, Clock, Target } from "lucide-react";
import { useData } from "@/lib/store";
import { currentMonth, nameOf, other, periodOf, sourceFor } from "@/lib/calc";
import type { MonthItem, Person } from "@/lib/types";
import { FirstRun, MonthHeader } from "@/components/MonthHeader";
import { Money } from "@/components/ui";
import { byUrgency, eventTasks, useTasks, type PaydayGroup, type RouteFix, type Task } from "@/components/tasks";
import { dDay, dateWithDay, monthLabel, num, shortDate } from "@/lib/format";
import { haptic, shareText } from "@/lib/native";
import { nudgeId, sentRecently } from "@/lib/partner";
import { TaskRow } from "@/components/TaskRow";
import { RouteFixSheet, SalaryFixSheet } from "@/components/RouteFixSheet";
import { MAX_STEPS, StepTrack } from "@/components/StepTrack";
import { MonthClose } from "@/components/MonthClose";
import { Morph, still, tokens, useMorphFlip } from "@/components/Morph";
import { Arrange, Slot } from "@/components/Arrange";
import { TaskMeter } from "@/components/BudgetCard";
import { Button } from "@/components/ds/Button";

/** 체크에서 옮길 수 있는 카드와 처음 순서 (폰) */
const CHECK_CARDS = ["payday", "summary", "saving", "cards", "settle", "todos", "close"];

/**
 * 할 일 줄 — 끝낸 줄은 아래 "✓ 끝낸 N건 · 보기" 한 줄로 접어 남은 일만 보이게 한다.
 * all: 이미 "보기"를 눌러 펼친 안쪽이라 끝낸 줄까지 모두 보인다(보기를 또 누르게 하지 않는다)
 */
function Rows({ tasks, expandable, fix, all }: { tasks: Task[]; expandable?: boolean; fix?: RouteFix; all?: boolean }) {
  const [open, setOpen] = useState(false);
  // 보기·접기는 이 컴포넌트만 다시 그리므로 바깥 Morph 에 바뀐다고 알린다
  const flip = useMorphFlip();
  const sorted = [...tasks].sort(byUrgency);
  const done = sorted.filter((t) => t.done).length;
  const shown = open || all ? sorted : sorted.filter((t) => !t.done);
  // 키보드로 체크하면 그 줄이 목록에서 빠지며 초점이 BODY 로 떨어진다 — 같은 자리(다음 줄)의 체크, 없으면 "끝낸 N건" 줄로 옮긴다
  const list = useRef<HTMLDivElement>(null);
  const fold = useRef<HTMLButtonElement>(null);
  const checked = useRef<{ i: number; t: number } | null>(null);
  const keys = shown.map((t) => t.key).join("|");
  useLayoutEffect(() => {
    const c = checked.current;
    checked.current = null;
    const a = document.activeElement;
    if (!c || (a && a !== document.body) || performance.now() - c.t > 2000) return;
    const checks = [...(list.current?.querySelectorAll<HTMLElement>(":scope > .row .check") ?? [])];
    (checks[Math.min(c.i, checks.length - 1)] ?? fold.current)?.focus({ preventScroll: true });
  }, [keys]);
  return (
    <>
      {shown.length > 0 && (
        <div
          ref={list}
          className="rows"
          style={{ ["--inset" as string]: "40px" }}
          onClickCapture={(e) => {
            const row = (e.target as Element).closest(".check")?.closest(".row");
            if (row && list.current) checked.current = { i: [...list.current.querySelectorAll(":scope > .row")].indexOf(row), t: performance.now() };
          }}
        >
          {shown.map((t) => (
            <TaskRow key={t.key} task={t} expandable={expandable} fix={fix} />
          ))}
        </div>
      )}
      {done > 0 && !all && (
        <button ref={fold} type="button" className={`fold-row${shown.length > 0 ? " ruled" : ""}`} aria-expanded={open} onClick={() => flip(() => setOpen((v) => !v))}>
          <span className="fold-t">
            <Check aria-hidden="true" />
            {done === sorted.length ? `모두 끝냈어요 · ${done}건` : `끝낸 ${done}건`}
          </span>
          <span className="fold-a">
            {open ? "접기" : "보기"}
            <ChevronDown aria-hidden="true" />
          </span>
        </button>
      )}
    </>
  );
}

/** 상대 몫 할 일은 한 줄로 접어 두고("예진 것 2건 · 남은 1건"), 누르면 펼친다 */
function Others({ name, tasks, ruled }: { name: string; tasks: Task[]; ruled: boolean }) {
  const [open, setOpen] = useState(false);
  const flip = useMorphFlip();
  const left = tasks.filter((t) => !t.done).length;
  return (
    <>
      <button type="button" className={`fold-row others${ruled ? " ruled" : ""}`} aria-expanded={open} onClick={() => flip(() => setOpen((v) => !v))}>
        <span className="fold-t">
          {name} 것 {tasks.length}건{left > 0 ? ` · 남은 ${left}건` : " · 모두 끝냄"}
        </span>
        <span className="fold-a">
          {open ? "접기" : "보기"}
          <ChevronDown aria-hidden="true" />
        </span>
      </button>
      {open && <Rows tasks={tasks} all />}
    </>
  );
}

/**
 * 내 것이 모두 끝났는데 상대 것도 있을 때: 접는 줄을 하나로 합친다.
 * "내 것 끝낸 N건"과 "예진 것 M건"을 따로 두면 전부 보려고 보기를 두 번 눌러야 한다
 */
function Both({ name, mine, theirs }: { name: string; mine: Task[]; theirs: Task[] }) {
  const [open, setOpen] = useState(false);
  const flip = useMorphFlip();
  const left = theirs.filter((t) => !t.done).length;
  return (
    <>
      <button type="button" className="fold-row" aria-expanded={open} onClick={() => flip(() => setOpen((v) => !v))}>
        <span className="fold-t">
          <Check aria-hidden="true" />
          {`내 것 ${mine.length}건 끝 · ${name} 것 ${theirs.length}건${left > 0 ? ` · 남은 ${left}건` : " · 모두 끝냄"}`}
        </span>
        <span className="fold-a">
          {open ? "접기" : "보기"}
          <ChevronDown aria-hidden="true" />
        </span>
      </button>
      {open && (
        <>
          <Rows tasks={mine} all />
          <div className="fold-row ruled" style={{ minHeight: 0 }}>
            <span className="fold-t">{name} 것</span>
          </div>
          <Rows tasks={theirs} all />
        </>
      )}
    </>
  );
}

/**
 * 카드 위 이름표 + 끝낸 수, 카드 안에는 할 일 줄만. 체크하면 줄이 끝낸 쪽으로 스르륵 옮겨 간다.
 * 내 것·공동 것을 먼저 보이고, 상대 것은 아래 한 줄로 접어 둔다(각자 월급날·카드 결제일이 달라 내 할 일부터)
 */
function Section({ id, title, tasks, empty, foot, me, otherName }: { id: string; title: string; tasks: Task[]; empty: string; foot?: React.ReactNode; me?: Person; otherName?: string }) {
  const done = tasks.filter((t) => t.done).length;
  const theirs = me ? tasks.filter((t) => t.person === other(me)) : [];
  const mine = me ? tasks.filter((t) => t.person !== other(me)) : tasks;
  return (
    <section className="group" aria-labelledby={id}>
      <div className="group-head">
        <h2 id={id}>{title}</h2>
        {tasks.length > 0 && <span className="aside num">{`${done} / ${tasks.length}`}</span>}
      </div>
      <Morph className="card" track=":scope > *, .rows > *" follow quick>
        {tasks.length === 0 ? (
          <p className="empty">{empty}</p>
        ) : (
          mine.length > 0 && theirs.length > 0 && mine.every((t) => t.done) ? (
            <Both name={otherName ?? ""} mine={mine} theirs={theirs} />
          ) : (
          <>
            {mine.length > 0 && <Rows tasks={mine} />}
            {theirs.length > 0 && <Others name={otherName ?? ""} tasks={theirs} ruled={mine.length > 0} />}
          </>
          )
        )}
        {foot}
      </Morph>
    </section>
  );
}

/**
 * 맨 위 요약 카드 (토스·뱅크샐러드의 요약 카드처럼) — 화면 머리는 달만 두고 답은 여기에.
 * 큰 숫자는 남은 건수, 그 아래 진행 막대, 남은 묶음마다 한 줄(건수 · 금액). 줄을 누르면 그 섹션으로 내려간다.
 */
function CheckSummary({ label, done, total, parts }: { label: string; done: number; total: number; parts: { id: string; name: string; tasks: Task[] }[] }) {
  const left = total - done;
  const rows = parts
    .map((p) => {
      const l = p.tasks.filter((t) => !t.done);
      return { ...p, count: l.length, amount: l.reduce((a, t) => a + t.amount, 0) };
    })
    .filter((p) => p.count > 0);
  const go = (id: string) => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };
  return (
    <section className="card check-sum" aria-labelledby="sum-h">
      {/* 모두 끝내면 큰 숫자·막대·남은 줄 대신 한 줄로 줄어든다(Morph) — 축하는 100% 화면이 맡는다 */}
      <Morph track=":scope > *">
      {left === 0 && total > 0 ? (
        <p className="done-line">
          <CircleCheck aria-hidden="true" />
          <span id="sum-h">{label}를 모두 끝냈어요</span>
          <span className="num">{`${done} / ${total}`}</span>
        </p>
      ) : (
      <>
      <div className="sum-head">
        <h2 id="sum-h" className="hero-label">{label}</h2>
        <span className="num">{`${done} / ${total}`}</span>
      </div>
      <p className="hero-amt">
        {left === 0 ? (
          "모두 끝냈어요"
        ) : (
          <>
            {left}
            <small>건 남았어요</small>
          </>
        )}
      </p>
      <TaskMeter done={done} total={total} />
      {rows.length > 0 && (
        <ul className="sum-left">
          {rows.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => go(r.id)}>
                <span className="n">{r.name}</span>
                <span className="v">
                  {r.count}건{r.amount > 0 && <> · <Money value={r.amount} /></>}
                </span>
                <ChevronRight aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      </>
      )}
      </Morph>
    </section>
  );
}

/** 한 사람의 월급날: 그날 자기 월급통장에서 옮길 돈. 머리는 칸 나눈 진행 막대(StepTrack), 아래는 할 일 줄 */
/**
 * 콕 찌르기 — 상대 월급날이 지났는데 옮길 돈이 남았으면 상대에게 알린다.
 * 앱 안 알림(nudges 표 → 상대 종·토스트, 하루 한 번)과 함께, 카톡 같은 앱으로 보낼 글을 공유 창으로 연다.
 */
function NudgeFoot({ g, name, month, count, amount }: { g: PaydayGroup; name: string; month: string; count: number; amount: number }) {
  const { data, me, batchResult, toast } = useData();
  const send = async () => {
    haptic(10);
    const title = `${name} 월급날 옮길 돈 ${count}건 · ${num(amount)}원이 남았어요`;
    const again = sentRecently(data.nudges, me, g.person, month, Date.now());
    // 저장은 시작만 하고 공유 창을 먼저 연다 — 공유·복사는 누른 순간(사용자 제스처) 안에 불러야 막히지 않는다
    const saving = again ? null : batchResult([upsertOp("nudges", [{ id: nudgeId(), to_person: g.person, month, title }])]);
    const r = await shareText(`[한지붕] ${title}`);
    const result = await saving;
    // 앱 알림과 공유 결과는 각각 확인한다. 거절·충돌 알림은 스토어에서 한 번만 보인다.
    if (result === "rejected" || result === "conflict") return;
    const app = result === "saved" ? `${name}에게 앱 알림을 보냈어요` : again ? "오늘 앱 알림을 이미 요청했어요" : "";
    if (r === "none") {
      toast([app, "공유 창을 열거나 보낼 글을 복사하지 못했어요"].filter(Boolean).join(" · "), undefined, { error: true, key: "nudge-share-failed" });
    } else if (r === "copied") {
      toast([app, "보낼 글을 복사했어요"].filter(Boolean).join(" · "));
    } else if (app) {
      toast(app);
    }
  };
  return (
    <div className="card-foot">
      <span className="s">앱 알림과 함께 카톡으로도 보낼 수 있어요</span>
      <Button onClick={send} onActionError={() => toast("알림을 보내지 못했어요. 다시 콕 찌르기를 눌러 주세요", undefined, { error: true, key: "nudge-failed" })}>
        <BellRing aria-hidden="true" /> 콕 찌르기
      </Button>
    </div>
  );
}

function PaydaySection({
  g,
  today,
  name,
  month,
  quiet = false,
  fix,
  onSalary,
}: {
  g: PaydayGroup;
  today: string;
  name: string;
  month: string;
  quiet?: boolean;
  fix: RouteFix;
  onSalary: () => void;
}) {
  const { data, doneSeq, toast } = useData();
  // 콕 찌르기는 이번 달에만 — 받는 쪽 종은 이번 달 옮길 돈이 남았을 때만 보여 준다
  const current = month === currentMonth(data.settings.cycle_start, today);
  const id = `pay-${g.person}`;
  // 상대의 월급날은 머리와 남은 상태 한 줄만, 옮길 돈 줄은 눌러야 펼친다
  const [open, setOpen] = useState(!quiet);
  const flip = useMorphFlip();
  const left = g.transfers.filter((t) => !t.done);
  const done = g.transfers.length - left.length;
  const leftAmount = left.reduce((a, t) => a + t.amount, 0);
  const arrived = g.date <= today;
  const early = left.filter((t) => t.early);
  const sum = (l: Task[]) => l.reduce((a, t) => a + t.amount, 0);
  // 월급통장을 안 정했으면 이 사람의 옮길 돈이 모두 '계좌 미지정'에서 나간다 — 머리에서 한 번 고른다.
  // 이미 손으로 체크한 줄이 있으면 두지 않는다(정하면 이체 id 가 바뀌어 체크가 '옮길 돈이 없어졌어요' 줄로 떨어진다)
  const noSalary = g.transfers.some((t) => t.transfer && t.transfer.from === null);
  const salaryFix = noSalary && !g.transfers.some((t) => t.done && t.transfer?.from === null);
  // 옮길 곳을 정해야 하는 줄 (접혀 있어도 보이게 접힌 줄 글에 센다)
  const toFix = left.filter((t) => t.transfer && t.transfer.to === null).length;
  // 내 월급날 옮길 돈을 이 기기에서 마지막 하나까지 체크한 순간: 카드가 살짝 부풀고 진동·토스트 (월급날 의식의 끝)
  const card = useRef<HTMLElement>(null);
  const seen = useRef({ left: left.length, seq: doneSeq });
  useEffect(() => {
    const was = seen.current;
    seen.current = { left: left.length, seq: doneSeq };
    if (quiet || was.left === 0 || left.length !== 0 || doneSeq === was.seq) return;
    haptic([10, 50, 14]);
    toast(`${name} 월급날 옮길 돈을 모두 옮겼어요`);
    const t = tokens();
    if (!still()) card.current?.animate([{ transform: "scale(1)" }, { transform: "scale(1.02)", offset: 0.4 }, { transform: "scale(1)" }], { duration: t.move, easing: t.out });
  }, [left.length, doneSeq, quiet, name, toast]);
  const when = <span className={arrived && left.length > 0 ? "neg" : undefined}>{dDay(g.date, today)}</span>;
  let status: React.ReactNode;
  if (left.length === 0) status = "모두 옮겼어요.";
  else if (!arrived) {
    const onPay = left.filter((t) => !t.early);
    status = (
      <>
        {when} · 남은 <strong className="num">{left.length}건</strong> · <Money value={leftAmount} />
        {early.length > 0 && onPay.length > 0 && (
          <>
            {" "}· 월급이 들어오면 <strong className="num">{onPay.length}건</strong> · <Money value={sum(onPay)} />을 옮겨요.
          </>
        )}
        {early.length > 0 && (
          <>
            {" "}결제일이 이번 월급날보다 빠른 <strong className="num">{early.length}건</strong> · <Money value={sum(early)} />은 지난 월급({shortDate(g.prevDate)})에서 미리 옮겨요.
          </>
        )}
      </>
    );
  } else
    status = (
      <>
        {g.date === today ? "오늘 월급날" : when} · 남은 <strong className="num">{left.length}건</strong> · <Money value={leftAmount} />
      </>
    );
  return (
    <section className="card payday" aria-labelledby={id} ref={card}>
      <div className="card-head">
        <h3 id={id}>{quiet ? `${name} 월급날` : "내 월급날"}</h3>
        <span className="aside">{dateWithDay(g.date)}</span>
      </div>
      {g.transfers.length === 0 ? (
        <p className="empty">이번 달에 옮길 돈이 없어요.</p>
      ) : (
        <>
          <p className="step-meta">
            <Clock aria-hidden="true" />
            <span>{status}</span>
          </p>
          <p className="step-meta">
            <Target aria-hidden="true" />
            <span>
              <b className="num">
                {done} / {g.transfers.length}
              </b>
              건 옮김
            </span>
          </p>
          {noSalary && (
            <div className="fix-line">
              <span>{name} 월급통장을 정하면 어디서 옮길지 나와요</span>
              {/* 손으로 체크한 '계좌 미지정' 줄이 있으면 정할 때 그 체크가 흐트러진다 — 설정에서 고르게 둔다 */}
              {salaryFix ? (
                <Button variant="tinted" size="sm" onClick={onSalary}>
                  월급통장 정하기
                </Button>
              ) : (
                <Link href={`/settings/?s=people#a-${g.person}`} className="btn sm secondary">
                  설정에서 정하기
                </Link>
              )}
            </div>
          )}
          {/* 진행 막대는 접혀 있어도 늘 보인다 — 접는 것은 옮길 돈 줄뿐 */}
          {g.transfers.length <= MAX_STEPS && <StepTrack done={done} total={g.transfers.length} />}
          {/* 끝낸 건 보기·접기, 나눠 낸 몫 펼치기: 줄이 차례로 떠오르고 상자 높이가 따라간다 */}
          <Morph track=":scope > *, .rows > *" follow quick>
            {open ? (
              <Rows tasks={g.transfers} expandable fix={fix} all={quiet} />
            ) : (
              <button type="button" className="fold-row ruled" aria-expanded={false} onClick={() => flip(() => setOpen(true))}>
                <span className="fold-t">
                  옮길 돈 {g.transfers.length}건{toFix > 0 ? ` · 정할 곳 ${toFix}건` : ""}
                </span>
                <span className="fold-a">
                  보기
                  <ChevronDown aria-hidden="true" />
                </span>
              </button>
            )}
          </Morph>
          {quiet && current && arrived && left.length > 0 && <NudgeFoot g={g} name={name} month={month} count={left.length} amount={leftAmount} />}
        </>
      )}
    </section>
  );
}

export default function CheckPage() {
  const { data, month, today, toggleCheck, me } = useData();
  const otherName = nameOf(data.settings, other(me));
  const s = data.settings;
  const { tasks, transfers, pays, bills, settle, paydays, started } = useTasks(month);
  // 달력에서 만든 할 일(재산세 내기 등) — 같은 가계부 달(예: 10/25~11/24). 이체·납부 진행률과 축하에는 넣지 않는다
  const p = periodOf(month, s.cycle_start);
  const todos = useMemo(() => eventTasks(data, p.start, p.last, toggleCheck), [data, p.start, p.last, toggleCheck]);
  // '어디서 나가는지 정하기'·'월급통장 정하기' 시트 — 줄·카드가 저장으로 바뀌거나 사라져도 닫히는 동안 남게 여기서 연다.
  // 열 때의 항목을 붙잡아 두고, 열 때마다 새 key 로 그려 그때 값에서 시작한다
  const [routeFix, setRouteFix] = useState<{ items: MonthItem[]; person: Person; open: boolean; n: number }>({ items: [], person: "a", open: false, n: 0 });
  const [salaryFix, setSalaryFix] = useState<{ person: Person; open: boolean; n: number }>({ person: "a", open: false, n: 0 });
  // 이미 체크한 '계좌 미지정' 줄(두 사람 모두)에 든 항목·카드 — 이걸 바꾸면 그 체크가 '옮길 돈이 없어졌어요' 줄로 떨어진다
  const doneNone = transfers.flatMap((t) => (t.done && t.transfer && t.transfer.to === null ? t.transfer.parts.map((x) => x.item) : []));
  const lockedItems = new Set(doneNone.map((i) => i.id));
  // 항목의 두 사람 몫이 나가는 카드 (B 몫을 따로 정했으면 두 장)
  const cardsOf = (i: MonthItem) => [sourceFor(i, "a"), sourceFor(i, "b")].flatMap((x) => (x.method === "card_auto" && x.card_id ? [x.card_id] : []));
  const lockedCards = new Set(doneNone.flatMap(cardsOf));
  const fix: RouteFix = {
    open: (items, person) => setRouteFix((f) => ({ items, person, open: true, n: f.n + 1 })),
    salary: (person) => setSalaryFix((f) => ({ person, open: true, n: f.n + 1 })),
    locked: (items) => items.some((i) => lockedItems.has(i.id) || cardsOf(i).some((c) => lockedCards.has(c))),
  };

  if (!started) {
    return (
      <>
        <MonthHeader name="체크" />
        <FirstRun />
      </>
    );
  }

  const done = tasks.filter((t) => t.done).length;
  const saving = pays.filter((t) => t.item?.group === "saving");

  return (
    <>
      <MonthHeader name="체크" />

      {/* 모자란 정보(월급통장·나가는 곳)는 빼지 않고 '계좌 미지정' 이체로 넣었다 — 맨 위 안내 대신 그 줄·월급날 카드에서 바로 정한다 */}
      <RouteFixSheet key={`route-${routeFix.n}`} open={routeFix.open} onOpenChange={(v) => setRouteFix((f) => ({ ...f, open: v }))} items={routeFix.items} person={routeFix.person} />
      <SalaryFixSheet key={`salary-${salaryFix.n}`} open={salaryFix.open} onOpenChange={(v) => setSalaryFix((f) => ({ ...f, open: v }))} person={salaryFix.person} />
      {/* 폰에서는 카드를 꾹 눌러 옮긴다 */}
      <Arrange page="check" defaults={CHECK_CARDS}>
        <div className="col span-7">
          <Slot k="payday">
            <section className="group" aria-labelledby="payday-h">
              <div className="group-head">
                <h2 id="payday-h">월급날에 옮길 돈</h2>
              </div>
              <div className="stack">
                {/* 내 월급날을 먼저 (날짜가 늦어도), 상대 월급날은 접어서 */}
                {[...paydays]
                  .sort((x, y) => Number(x.person !== me) - Number(y.person !== me))
                  .map((g) => (
                    <PaydaySection
                      key={g.person}
                      g={g}
                      today={today}
                      name={nameOf(s, g.person)}
                      month={month}
                      quiet={g.person !== me}
                      fix={fix}
                      onSalary={() => setSalaryFix((f) => ({ person: g.person, open: true, n: f.n + 1 }))}
                    />
                  ))}
              </div>
            </section>
          </Slot>
          <Slot k="summary">
            <CheckSummary
              label={`${monthLabel(month)} 체크`}
              done={done}
              total={tasks.length}
              parts={[
                { id: "payday-h", name: "옮길 돈", tasks: transfers },
                { id: "saving", name: "저축·투자", tasks: saving },
                { id: "cards", name: "카드값", tasks: bills },
                { id: "settle", name: "두 사람 정산", tasks: settle ? [settle] : [] },
              ]}
            />
          </Slot>
        </div>
        <div className="col span-5">
          <Slot k="saving">
            <Section id="saving" title="저축·투자 납입" tasks={saving} empty="이번 달 저축 항목이 없어요." me={me} otherName={otherName} />
          </Slot>
          <Slot k="cards">
            <Section id="cards" title="카드값 준비" tasks={bills} empty="이번 달에 결제되는 카드값이 없어요." me={me} otherName={otherName} />
          </Slot>
          {settle && (
            <Slot k="settle">
              <Section id="settle" title="두 사람 정산" tasks={[settle]} empty="" />
            </Slot>
          )}
          <Slot k="todos">
            <Section
              id="todos"
              title="할 일"
              tasks={todos}
              empty="이번 달 할 일이 없어요. 달력의 일정 추가에서 ‘할 일’을 고르면 여기에도 모여요."
              foot={
                <div className="card-foot">
                  <span />
                  <Link href="/calendar" className="aside">
                    달력에서 보기
                  </Link>
                </div>
              }
            />
          </Slot>
          <Slot k="close">
            <MonthClose key={month} month={month} />
          </Slot>
        </div>
      </Arrange>

    </>
  );
}
