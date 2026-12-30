"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronRight, TriangleAlert } from "lucide-react";
import type { Data, WeddingItem, WeddingTodo } from "@/lib/types";
import { useData } from "@/lib/store";
import { eul, num, parseYmd } from "@/lib/format";
import { haptic } from "@/lib/native";
import { upsertOp } from "@/lib/repo";
import { issueOf, known, lineName, payOps, sumRange, unpayOps, weddingChecks, weddingItems, weddingTotals, type Change, type PaidFields, type WeddingLine } from "@/lib/wedding";
import { Celebrate } from "@/components/Celebrate";
import { Button } from "@/components/ds/Button";
import { Checkbox } from "@/components/ds/Checkbox";
import { Disclosure } from "@/components/ds/Disclosure";
import { EmptyState } from "@/components/ds/EmptyState";
import { Icon } from "@/components/ds/Icon";
import { ListRow } from "@/components/ds/ListRow";
import { PersonMark } from "@/components/ds/PersonMark";
import { Progress } from "@/components/ds/Progress";
import { holdSecondTap } from "@/components/finish";
import { Morph, still, tokens } from "@/components/Morph";
import { dayText, paidText, payerName, RangeMoney } from "./parts";
import { PaySheet, type PayPart } from "./PaySheet";
import { WeddingItemSheet } from "./WeddingItemSheet";

const daysTo = (day: string, today: string) => Math.round((parseYmd(day).getTime() - parseYmd(today).getTime()) / 86_400_000);
const monthText = (month: string, today: string) => `${month.slice(0, 4) === today.slice(0, 4) ? "" : `${month.slice(0, 4)}년 `}${Number(month.slice(5))}월`;

/** 체크 › 결혼 준비 — 다음에 낼 것부터 내고, 돈이 들지 않는 할 일을 끝낸다 */
export function WeddingCheck() {
  const { data: live, today, me, batch, toast, latest, moved } = useData();
  const router = useRouter();
  const [paying, setPaying] = useState<{ open: boolean; line: WeddingLine | null }>({ open: false, line: null });
  const [sheet, setSheet] = useState<{ open: boolean; item?: WeddingItem }>({ open: false });
  const [undatedOpen, setUndatedOpen] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);

  // 저장은 곧바로 하고, 화면만 체크가 그려지는 동안 옛 목록에 머문다. 저장이 거절되면 줄은 그대로 남는다
  const [held, setHeld] = useState<{ data: Data; key: string } | null>(null);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const hold = (key: string, ms: number) => {
    setHeld({ data: live, key });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setHeld(null);
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) document.getElementById("wd-hero-h")?.focus({ preventScroll: true });
      });
    }, ms);
  };
  const data = held?.data ?? live;
  const drawn = (key: string) => held?.key === key;

  const c = weddingChecks(data, today);
  const paidLines = weddingItems(data)
    .flatMap((v) => v.lines)
    .filter((l) => l.paid)
    .sort((a, b) => b.payment.paid_on!.localeCompare(a.payment.paid_on!));
  const issues = paidLines.filter((l) => issueOf(l.payment, moved.get(l.payment.spending_id ?? "")));
  const byDue = (a: WeddingTodo, b: WeddingTodo) => (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999") || a.sort - b.sort;
  const todos = data.wedding_todos.filter((x) => !x.done_on).sort(byDue);
  const finishedTodos = data.wedding_todos.filter((x) => x.done_on);

  // 이 기기에서 마지막 것을 낸 순간에만 축하한다 — 상대가 냈거나 앱을 다시 열면 띄우지 않는다
  const all = (d: Data) => {
    const now = weddingChecks(d, today);
    return now.count > 0 && now.done === now.count;
  };
  const [play, setPlay] = useState(0);

  const send = async (change: Change, text: string) => {
    if (!(await batch(change.ops))) return false;
    toast(text, () => {
      const now = latest();
      const ops = now ? change.undo(now) : [];
      if (ops.length) void batch(ops);
    });
    return true;
  };
  const pay = async (line: WeddingLine, money: PaidFields, part?: PayPart) => {
    const { move, press } = tokens();
    holdSecondTap();
    hold(line.payment.id, still() ? press : move + press);
    if ((await send(payOps(line, money, part), `${lineName(line)} ${num(money.paid_amount)}원 냈어요`)) && all(latest() ?? live)) setPlay((n) => n + 1);
  };
  const toggleTodo = (x: WeddingTodo) => {
    if (drawn(x.id)) return;
    const done = !x.done_on;
    haptic();
    if (done) hold(x.id, still() ? tokens().press : tokens().move);
    void send(
      {
        ops: [upsertOp("wedding_todos", [known({ ...x, done_on: done ? today : null, done_by: done ? me : null })])],
        undo: (now) => {
          const row = now.wedding_todos.find((r) => r.id === x.id);
          return row ? [upsertOp("wedding_todos", [known({ ...row, done_on: x.done_on, done_by: x.done_by })])] : [];
        },
      },
      done ? `${eul(x.title)} 끝냈어요` : "다시 할 일로 옮겼어요",
    );
  };

  const payRow = (l: WeddingLine) => (
    <div key={l.payment.id} className="hold" data-pay={l.payment.id}>
      <ListRow
        lead={<Checkbox on={drawn(l.payment.id)} label={`${lineName(l)} 냈어요`} onToggle={() => setPaying({ open: true, line: l })} />}
        trail={
          <div className="r">
            <RangeMoney value={l.amount} />
          </div>
        }
      >
        <div>
          <div className="t">{lineName(l)}</div>
          {l.due ? (
            <div className={`s wrap${l.due < today ? " late" : ""}`}>{l.due < today ? `${dayText(l.due, today)} · ${-daysTo(l.due, today)}일 지났어요` : dayText(l.due, today)}</div>
          ) : (
            <Button variant="tinted" size="sm" className="fix-btn" aria-label={`${lineName(l)} 날짜 정하기`} onClick={() => setSheet({ open: true, item: l.item })}>
              날짜 정하기
            </Button>
          )}
        </div>
      </ListRow>
    </div>
  );
  const todoRow = (x: WeddingTodo) => (
    <div key={x.id} className="hold">
      <ListRow lead={<Checkbox on={x.done_on !== null || drawn(x.id)} label={`${x.title} 끝냈어요`} onToggle={() => toggleTodo(x)} />}>
        <div>
          <div className="t">{x.title}</div>
          <div className={`s wrap wd-who${!x.done_on && x.due_on && x.due_on < today ? " late" : ""}`}>
            <PersonMark owner={x.owner} size={16} />
            {[payerName(data, x.owner), x.done_on ? `${dayText(x.done_on, today)}에 끝냈어요` : x.due_on ? `${dayText(x.due_on, today)}까지` : null].filter(Boolean).join(" · ")}
          </div>
        </div>
      </ListRow>
    </div>
  );

  const n = c.next;
  const deposits = n ? paidLines.filter((l) => l.item.id === n.item.id) : [];
  const empty = c.count === 0 && data.wedding_todos.length === 0;
  const finished = paidLines.length + finishedTodos.length;
  const month = monthText(c.month, today);

  return (
    <div className="wd-check">
      {empty ? (
        <EmptyState title="아직 적은 것이 없어요" body="플랜에서 낼 돈과 할 일을 넣으면 날짜가 가까운 것부터 여기 나와요." action="플랜에서 넣기" onAction={() => router.push("/plan/")} />
      ) : (
        <div className="grid">
          <div className="col span-7">
            {c.count > 0 && (
              <section className="ck-hero" aria-labelledby="wd-hero-h">
                <h2 id="wd-hero-h" tabIndex={-1}>
                  {n || !c.undated.length ? `${month}에 낼 돈` : "앞으로 낼 돈"}
                </h2>
                <p className="ck-total">{c.left.max > 0 ? <RangeMoney value={c.left} animate /> : c.done === c.count ? "모두 냈어요" : !n ? <RangeMoney value={sumRange(c.undated.map((l) => l.amount))} animate /> : "다 냈어요"}</p>
                <Progress value={c.done / c.count} label={`결혼 준비 ${c.count}건 중 ${c.done}건 냈어요`} />
                <p className="ck-count">
                  <span>{n && !c.current ? `${Number(today.slice(5, 7))}월에는 낼 돈이 없어요` : c.undated.length && !n ? "낼 날을 정하면 순서대로 보여요" : ""}</span>
                  <span>
                    {c.count}건 중 {c.done}건 냈어요
                  </span>
                </p>
              </section>
            )}
            {issues.length > 0 && (
              <section className="ck-group" aria-labelledby="wd-issue-h">
                <div className="group-head">
                  <h2 id="wd-issue-h">확인할 것</h2>
                </div>
                <div className="rows">
                  {issues.map((l) => (
                    <ListRow
                      key={l.payment.id}
                      onClick={() => setSheet({ open: true, item: l.item })}
                      lead={
                        <span className="ck-lead warn">
                          <Icon icon={TriangleAlert} />
                        </span>
                      }
                      trail={<Icon icon={ChevronRight} />}
                    >
                      <div>
                        <div className="t">{lineName(l)}</div>
                        <div className="s wrap">{issueOf(l.payment, moved.get(l.payment.spending_id!)) === "canceled" ? "카드 기록이 취소됐어요" : "옮긴 카드 기록이 바뀌었어요"}</div>
                      </div>
                    </ListRow>
                  ))}
                </div>
              </section>
            )}
            {n && (
              <div className="ck-send-list">
                <Morph track=".rows > *, .ck-now" follow quick>
                  <div key={n.payment.id} className="ck-now" data-pay={n.payment.id}>
                    <div className="ck-now-top">
                      <span>다음에 낼 것</span>
                      <span className={n.due! < today ? "late" : undefined}>
                        {dayText(n.due!, today)} · {n.due! < today ? `${-daysTo(n.due!, today)}일 지났어요` : n.due === today ? "오늘" : `${daysTo(n.due!, today)}일 남음`}
                      </span>
                    </div>
                    <h3>{lineName(n)}</h3>
                    <p className="ck-now-amt">
                      <RangeMoney value={n.amount} />
                    </p>
                    {deposits.length > 0 && <div className="s">{deposits.map((l) => `${l.label || "먼저"} ${num(l.payment.paid_amount!)}원`).join(", ")}은 냈어요</div>}
                    {n.item.source === "gift" && <div className="s">축의금으로 내요</div>}
                    <Button size="lg" block variant={c.far ? "gray" : "filled"} className="ck-send" onClick={() => setPaying({ open: true, line: n })}>
                      {drawn(n.payment.id) ? (
                        <svg className="wd-draw" viewBox="0 0 16 16" role="img" aria-label="냈어요">
                          <path d="M3.5 8.5 6.5 11.5 12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      ) : c.far ? (
                        "미리 냈어요"
                      ) : (
                        "냈어요"
                      )}
                    </Button>
                  </div>
                  {c.rest.length > 0 && <div className="rows">{c.rest.map(payRow)}</div>}
                </Morph>
              </div>
            )}
          </div>
          <div className="col span-5">
            {todos.length > 0 && (
              <section className="ck-group" aria-labelledby="wd-todo-h">
                <div className="group-head">
                  <h2 id="wd-todo-h">할 일</h2>
                </div>
                <Morph track=".rows > *" follow quick>
                  <div className="rows">{todos.map(todoRow)}</div>
                </Morph>
              </section>
            )}
            {c.undated.length > 0 && (
              <section className="ck-group" aria-labelledby="wd-undated-h">
                <div className="group-head">
                  <h2 id="wd-undated-h">날짜를 정할 것</h2>
                </div>
                <Morph track=".rows > *" follow quick>
                  <Disclosure icon={<Icon icon={CalendarDays} />} open={undatedOpen} onToggle={() => setUndatedOpen((v) => !v)}>
                    낼 날을 안 정한 것 <span className="num">{c.undated.length}건</span>
                  </Disclosure>
                  {undatedOpen && <div className="rows">{c.undated.map(payRow)}</div>}
                </Morph>
              </section>
            )}
            {finished > 0 && (
              <section className="ck-group">
                <Morph track=".rows > *" follow quick>
                  <Disclosure open={doneOpen} onToggle={() => setDoneOpen((v) => !v)} more="보기">
                    끝낸 것 <span className="num">{finished}건</span>
                  </Disclosure>
                  {doneOpen && (
                    <div className="rows">
                      {paidLines.map((l) => (
                        <div key={l.payment.id} className="hold">
                          <ListRow
                            lead={<Checkbox on label={`${lineName(l)} 낸 것 취소`} onToggle={() => void send(unpayOps(l.payment), `${lineName(l)} 낸 것을 취소했어요`)} />}
                            trail={
                              <div className="r">
                                <RangeMoney value={l.amount} />
                              </div>
                            }
                          >
                            <div>
                              <div className="t">{lineName(l)}</div>
                              <div className="s wrap">{paidText(data, l, today)}</div>
                            </div>
                          </ListRow>
                        </div>
                      ))}
                      {finishedTodos.map(todoRow)}
                    </div>
                  )}
                </Morph>
              </section>
            )}
          </div>
        </div>
      )}
      <PaySheet
        open={paying.open}
        line={paying.line}
        rows={live.wedding_payments.filter((p) => p.item_id === paying.line?.item.id)}
        onOpenChange={(open) => setPaying((x) => ({ ...x, open }))}
        onPay={(money, part) => paying.line && void pay(paying.line, money, part)}
      />
      <WeddingItemSheet open={sheet.open} item={sheet.item} onOpenChange={(open) => setSheet((x) => ({ ...x, open }))} />
      <Celebrate
        done={false}
        play={play}
        finished={all(live)}
        label="결혼 준비"
        chips={[{ name: "낸 것", count: weddingChecks(live, today).done }]}
        next={{ title: "결혼 준비 돌아보기", sub: `모두 ${num(weddingTotals(live).paid)}원 냈어요`, href: "/plan/", onGo: () => {} }}
      />
    </div>
  );
}
