"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { BellRing, ChevronRight, Layers, ReceiptText } from "lucide-react";
import { AskRow, AutoRow, SendCard, SendRow, TodoRow, personLead } from "@/components/CheckRows";
import { Button } from "@/components/ds/Button";
import { Disclosure } from "@/components/ds/Disclosure";
import { Icon } from "@/components/ds/Icon";
import { ListRow } from "@/components/ds/ListRow";
import { buttonClasses } from "@/components/ds/logic";
import { useFinish } from "@/components/finish";
import { TaskMeter } from "@/components/BudgetCard";
import { MonthClose } from "@/components/MonthClose";
import { FirstRun } from "@/components/MonthHeader";
import { Morph, useMorphFlip } from "@/components/Morph";
import { RouteFixSheet, SalaryFixSheet } from "@/components/RouteFixSheet";
import { TaskRow } from "@/components/TaskRow";
import { byUrgency, eventTasks, useTasks, waiting, type RouteFix, type Task } from "@/components/tasks";
import { Money } from "@/components/ui";
import { WeddingCheck } from "@/components/wedding/WeddingCheck";
import { WeddingViews } from "@/components/wedding/WeddingViews";
import { answer, useAnswered } from "@/lib/answered";
import { addMonths, currentMonth, monthRow, nameOf, other, paydayDate, periodOf, sourceFor, sum } from "@/lib/calc";
import { checkGroups, heroLabel, leftText, wantedTask } from "@/lib/check";
import { iga, monthDay, monthLabel, num } from "@/lib/format";
import { haptic, shareText } from "@/lib/native";
import { cameBack } from "@/lib/navigationMotion";
import { nudgeId, sentRecently } from "@/lib/partner";
import { upsertOp } from "@/lib/repo";
import { useData } from "@/lib/store";
import type { MonthItem, Person } from "@/lib/types";
import { weddingShown } from "@/lib/wedding";
import { showWedding, useWeddingView } from "@/lib/weddingView";

const total = (l: Task[]) => sum(l, (t) => t.amount);

function Group({ id, title, count, aside, children }: { id: string; title: string; count?: number; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="ck-group" aria-labelledby={id}>
      <div className="group-head">
        <h2 id={id}>{title}{count ? <> <span className="count">{count}<span className="sr-only">건</span></span></> : null}</h2>
        {aside}
      </div>
      <Morph track=".rows > *" follow quick>{children}</Morph>
    </section>
  );
}

/** 끝낸 줄 — 접어 두되, 끝낸 뒤 금액이 줄거나 없어진 줄은 안내가 묻히지 않게 늘 보인다 */
function Finished({ tasks, title, wanted }: { tasks: Task[]; title: string; wanted?: string }) {
  const [open, setOpen] = useState(() => tasks.some((t) => t.key === wanted));
  const flip = useMorphFlip();
  if (!tasks.length) return null;
  const shown = open ? tasks : tasks.filter((t) => t.drift);
  return (
    <>
      <Disclosure open={open} onToggle={() => flip(() => setOpen((v) => !v))} more="보기">
        {title} <span className="num">{tasks.length}건</span>
      </Disclosure>
      {shown.length > 0 && <div className="rows">{shown.map((t) => <div key={t.key} className="hold" data-task={t.key}><TaskRow task={t} expandable /></div>)}</div>}
    </>
  );
}

/** 상대가 보낼 것. 월급날 전이면 합쳐서 한 줄로 두고, 체크는 `대신 체크하기`를 눌러야 나온다 */
function Theirs({ tasks, name, person, today, nudge, fix, salaryFix, finish, unfold }: { unfold: boolean; tasks: Task[]; name: string; person: Person; today: string; nudge: React.ReactNode; fix: RouteFix; salaryFix: React.ReactNode; finish: (t: Task) => Promise<boolean> }) {
  const [open, setOpen] = useState(unfold);
  const [mark, setMark] = useState(false);
  const flip = useMorphFlip();
  const fold = tasks.length > 1 && tasks.every((t) => waiting(t, today));
  return (
    <>
      <div className="rows">
        {fold && (
          <ListRow aria-expanded={open} onClick={() => flip(() => setOpen((v) => !v))} lead={personLead(person)} trail={<div className="r"><Money value={total(tasks)} /></div>}>
            <div>
              <div className="t">보낼 돈 {tasks.length}건</div>
              <div className="s wrap">{name} · {monthDay(tasks[0].payday!)} 월급날에 시작해요</div>
            </div>
          </ListRow>
        )}
        {(!fold || open) && tasks.map((t) => <SendRow key={t.key} task={t} who={name} fix={fix} finish={finish} lead={mark ? undefined : personLead(person)} />)}
      </div>
      {salaryFix}
      {(!fold || open) && (
        <div className="ck-theirs-foot">
          {nudge}
          <Button variant="plain" aria-pressed={mark} onClick={() => setMark((v) => !v)}>{mark ? "대신 체크 그만하기" : "대신 체크하기"}</Button>
        </div>
      )}
    </>
  );
}

/**
 * 콕 찌르기 — 상대 월급날이 지났는데 옮길 돈이 남았으면 상대에게 알린다.
 * 앱 안 알림(nudges 표 → 상대 종·토스트, 하루 한 번)과 함께, 카톡 같은 앱으로 보낼 글을 공유 창으로 연다.
 */
function Nudge({ to, name, month, count, amount }: { to: Person; name: string; month: string; count: number; amount: number }) {
  const { data, me, batchResult, toast } = useData();
  const send = async () => {
    haptic(10);
    const title = `${name} 월급날 옮길 돈 ${count}건 · ${num(amount)}원이 남았어요`;
    const again = sentRecently(data.nudges, me, to, month, Date.now());
    // 저장은 시작만 하고 공유 창을 먼저 연다 — 공유·복사는 누른 순간(사용자 제스처) 안에 불러야 막히지 않는다
    const saving = again ? null : batchResult([upsertOp("nudges", [{ id: nudgeId(), to_person: to, month, title }])]);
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
    <Button variant="gray" onClick={send} onActionError={() => toast("알림을 보내지 못했어요. 다시 콕 찌르기를 눌러 주세요", undefined, { error: true, key: "nudge-failed" })}>
      <Icon icon={BellRing} /> 콕 찌르기
    </Button>
  );
}

/** 다른 화면에서 짚어 온 줄을 보이게 하고 초점을 둔다. 처음 한 번만, 뒤로 돌아왔으면 보던 자리를 지킨다 */
function useArrive(selector: string | null) {
  useEffect(() => {
    if (!selector || cameBack()) return;
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) return;
    el.tabIndex = -1;
    el.scrollIntoView({ block: "center" });
    el.dataset.arrived = "";
    // 종처럼 창에서 왔으면 창이 다 닫히며 누른 버튼으로 초점을 돌려준다. 그 뒤에 둔다
    let timer = 0;
    const focus = () => {
      if (document.querySelector('[role="dialog"]')) timer = window.setTimeout(focus, 100);
      else timer = window.setTimeout(() => el.focus({ preventScroll: true }), 30);
    };
    focus();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 끝내서 줄이 옮겨 가도 다시 따라가지 않는다
  }, []);
}

export default function CheckPage() {
  const q = useSearchParams();
  const { data, month } = useData();
  const wedding = useWeddingView() && weddingShown(data.settings);
  // 이번 달 할 일을 짚어 온 링크는 한 달 살림에서 찾는다
  const target = q.get("task") ?? q.get("who");
  useEffect(() => {
    if (target) showWedding(false);
  }, [target]);
  return (
    <div className={wedding || monthRow(data, month) ? "ck" : undefined}>
      <WeddingViews name="체크" household={<HouseholdCheck />} wedding={<WeddingCheck />} />
    </div>
  );
}

function HouseholdCheck() {
  const q = useSearchParams();
  const { data, month, today, toggleCheck, me, calDay, setCalDay, setLinkedMonth } = useData();
  const s = data.settings;
  const you = other(me);
  const otherName = nameOf(s, you);
  const { tasks, transfers, paydays, started } = useTasks(month);
  const answered = useAnswered();
  const done = useFinish();
  // 달력에서 만든 할 일(재산세 내기 등) — 같은 가계부 달(예: 10/25~11/24). 이체·납부 진행률과 축하에는 넣지 않는다
  const p = periodOf(month, s.cycle_start);
  // 달력의 달은 가계부 달과 따로라, 보던 가계부 달에 든 날로 연다
  const calendarDay = [calDay, today].find((d) => d >= p.start && d <= p.last) ?? `${month}-01`;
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

  const wanted = wantedTask([...tasks, ...todos], q.get("task"));
  const toTheirs = q.get("who") === you;
  useArrive(wanted ? `[data-task="${CSS.escape(wanted.key)}"]` : toTheirs ? "#ck-theirs-h" : null);

  if (!started) {
    return <FirstRun />;
  }

  const current = currentMonth(s.cycle_start, today);
  const g = checkGroups(tasks, me, today, (key) => answered(`check:${key}`) === today);
  // 짚어 온 것이 지금 보낼 것이면 맨 앞에 크게 세운다
  const [first, ...rest] = [...g.now].sort((x, y) => Number(y.key === wanted?.key) - Number(x.key === wanted?.key));
  const only = first?.transfer?.parts.length === 1 ? first.transfer.parts[0].item.id : null;
  const mine = [...g.now, ...g.later];
  const finish = (t: Task) => {
    const left = g.now.length + g.later.length + g.theirs.length + g.ask.length + g.soon.length;
    return done(t, t.kind === "event" ? undefined : left === 1 ? "all" : mine.length === 1 && mine[0].key === t.key ? "mine" : undefined);
  };
  const allDone = tasks.length > 0 && g.done.length === tasks.length;
  const nextMonth = addMonths(month, 1);
  const count = (who: Task["person"]) => tasks.filter((t) => t.person === who).length;
  const shares = [me, you, "joint" as const].filter(count).map((who) => `${who === "joint" ? "공동" : nameOf(s, who)} ${count(who)}`).join(" · ");
  const todoLeft = todos.filter((t) => !t.done).sort(byUrgency);
  const todoDone = todos.filter((t) => t.done);

  // 월급통장을 안 정했으면 이 사람의 옮길 돈이 모두 '계좌 미지정'에서 나간다 — 묶음에서 한 번 고른다.
  // 이미 손으로 체크한 줄이 있으면 설정에서 고르게 둔다(정하면 이체 id 가 바뀌어 체크가 '옮길 돈이 없어졌어요' 줄로 떨어진다)
  const salaryLine = (person: Person) => {
    const list = transfers.filter((t) => t.person === person && t.transfer?.from === null);
    if (!list.length) return null;
    return (
      <div className="ck-fix">
        <span>{nameOf(s, person)} 월급통장을 정하면 어디서 옮길지 나와요</span>
        {list.some((t) => t.done) ? (
          <Link href={`/settings/?s=people#a-${person}`} className={buttonClasses({ variant: "tinted", size: "sm" })}>설정에서 정하기</Link>
        ) : (
          <Button variant="tinted" size="sm" onClick={() => fix.salary(person)}>월급통장 정하기</Button>
        )}
      </div>
    );
  };

  // 콕 찌르기는 이번 달에만 — 받는 쪽 종은 이번 달 옮길 돈이 남았을 때만 보여 준다
  const yours = paydays.find((x) => x.person === you);
  const late = yours && month === current && yours.date <= today ? yours.transfers.filter((t) => !t.done) : [];

  return (
    <>
      <RouteFixSheet key={`route-${routeFix.n}`} open={routeFix.open} onOpenChange={(v) => setRouteFix((f) => ({ ...f, open: v }))} items={routeFix.items} person={routeFix.person} />
      <SalaryFixSheet key={`salary-${salaryFix.n}`} open={salaryFix.open} onOpenChange={(v) => setSalaryFix((f) => ({ ...f, open: v }))} person={salaryFix.person} />

      <div className="grid">
        <div className="col span-7">
          <section className="ck-hero" aria-labelledby="ck-hero-h">
            <h2 id="ck-hero-h" tabIndex={-1}>{heroLabel(g, month, current)}</h2>
            <p className="ck-total">{mine.length ? <Money value={total(mine)} animate /> : tasks.length ? "모두 보냈어요" : "보낼 돈이 없어요"}</p>
            {tasks.length > 0 && (
              <>
                <TaskMeter done={g.done.length} total={tasks.length} />
                <p className="ck-count">
                  <span>{allDone ? shares : leftText(g, otherName)}</span>
                  <span>{allDone ? `${tasks.length}건 모두 끝` : `둘이 합쳐 ${tasks.length}건 중 ${g.done.length}건 끝`}</span>
                </p>
              </>
            )}
          </section>

          {mine.length > 0 && (
            <section className="ck-send-list" aria-label="내가 보낼 것">
              <Morph track=":scope > *, .rows > *" follow quick>
                {salaryLine(me)}
                {first && <SendCard key={first.key} task={first} label={month < current ? `${monthLabel(month)}에 남은 것` : "지금 보낼 것"} fix={fix} finish={finish} />}
                {rest.length > 0 && <div className="rows">{rest.map((t) => <SendRow key={t.key} task={t} fix={fix} finish={finish} />)}</div>}
                {g.later.length > 0 && first && <h3 className="ck-later">{monthDay(g.later[0].payday!)} 월급날에 보낼 돈</h3>}
                {g.later.length > 0 && <div className="rows">{g.later.map((t) => <SendRow key={t.key} task={t} fix={fix} finish={finish} />)}</div>}
              </Morph>
              <Link href={only ? `/plan/?item=${encodeURIComponent(only)}` : "/plan/"} className="ck-plan">
                <Icon icon={Layers} />
                <span>금액이 다르면 플랜에서 고치기</span>
                <Icon icon={ChevronRight} />
              </Link>
            </section>
          )}

          {allDone && (
            <Group id="ck-next-h" title="이어서 볼 것">
              <div className="rows">
                <ListRow href="/plan/" onClick={(e) => setLinkedMonth(nextMonth, e.currentTarget.href)} lead={<span className="ck-lead"><Icon icon={Layers} /></span>} trail={<Icon icon={ChevronRight} />}>
                  <div>
                    <div className="t">다음 월급날 준비</div>
                    <div className="s wrap">{monthDay(paydayDate(nextMonth, s, me))} · {monthLabel(nextMonth)} 플랜에서 보낼 돈 보기</div>
                  </div>
                </ListRow>
                <ListRow href="/ledger/" lead={<span className="ck-lead"><Icon icon={ReceiptText} /></span>} trail={<Icon icon={ChevronRight} />}>
                  <div>
                    <div className="t">{monthLabel(month)}에 쓴 돈</div>
                    <div className="s wrap">가계부에서 지난달과 비교하기</div>
                  </div>
                </ListRow>
              </div>
            </Group>
          )}
        </div>

        <div className="col span-5">
          {g.ask.length > 0 && (
            <Group id="ck-ask-h" title="나갔는지 확인">
              <div className="rows">
                {g.ask.map((t) => t.person === you
                  ? <AutoRow key={t.key} task={t} finish={finish} />
                  : <AskRow key={t.key} task={t} finish={finish} notYet={() => answer(`check:${t.key}`, today)} />)}
              </div>
            </Group>
          )}
          {g.theirs.length > 0 && (
            <Group id="ck-theirs-h" title={`${iga(otherName)} 보낼 것`}>
              <Theirs unfold={toTheirs || g.theirs.some((t) => t.key === wanted?.key)} tasks={g.theirs} name={otherName} person={you} today={today} fix={fix} finish={finish} salaryFix={salaryLine(you)}
                nudge={late.length > 0 && <Nudge to={you} name={otherName} month={month} count={late.length} amount={total(late)} />} />
            </Group>
          )}
          {g.soon.length > 0 && (
            <Group id="ck-soon-h" title="곧 나갈 돈">
              <div className="rows">{g.soon.map((t) => <AutoRow key={t.key} task={t} finish={finish} />)}</div>
            </Group>
          )}
          {todos.length > 0 && (
            <Group id="ck-todos-h" title="할 일" count={todoLeft.length}
              aside={<Link href="/calendar/" className="aside" onClick={() => setCalDay(calendarDay, 0)}>달력</Link>}>
              {todoLeft.length > 0 && <div className="rows">{todoLeft.map((t) => <TodoRow key={t.key} task={t} finish={finish} />)}</div>}
              <Finished tasks={todoDone} title="끝낸 할 일" wanted={wanted?.key} />
            </Group>
          )}
          {g.done.length > 0 && (
            <section className="ck-done" aria-label="끝낸 것">
              <Morph track=":scope > *, .rows > *" follow quick><Finished tasks={g.done} title="끝낸 것" wanted={wanted?.key} /></Morph>
            </section>
          )}
          <MonthClose key={month} month={month} />
        </div>
      </div>
    </>
  );
}
