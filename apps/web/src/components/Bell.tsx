"use client";

import { taskHref } from "@/lib/check";
import { showWedding } from "@/lib/weddingView";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, BellOff, BellRing, CalendarCheck, CalendarDays, CalendarPlus, CreditCard, Heart, ReceiptText, Repeat, Smartphone, TrendingUp, Wallet, X } from "lucide-react";
import { Icon } from "./ds/Icon";
import type { Person } from "@/lib/types";
import { METHOD_LABEL } from "@/lib/types";
import { useData } from "@/lib/store";
import { addMonths, allowanceStatus, currentMonth, livingStatus, nameOf, paydayDate, periodOf, spendingsToReview } from "@/lib/calc";
import { ddayText, isPartnerJointAdd, nextOccurrence, summaryHref, timeText } from "@/lib/calendar";
import { eventKind } from "@/lib/ics";
import { dateWithDay, eul, iga, num, parseYmd, shortDate } from "@/lib/format";
import { isNudgeForMe, isPartnerJointSpend } from "@/lib/partner";
import { appCan, toApp, useInApp, useInstall, useNotifyOn } from "@/lib/native";
import { asking, byUrgency, dueState, eventTasks, useTasks, waiting, type Task } from "./tasks";
import { BudgetSheet, type BudgetBucket } from "./BudgetCard";
import { TaskRow } from "./TaskRow";
import { afterSheet } from "./ds/Layer";
import { Sheet } from "./ds/Sheet";
import { EmptyState } from "./ds/EmptyState";
import { usePendingClose } from "./ClosePrompt";
import { WeekReport, weekSummary } from "./WeekReport";
import { Badge } from "./ds/Badge";
import { Button, IconButton } from "./ds/Button";
import { Tag } from "./ds/Tag";
import { ListRow } from "./ds/ListRow";

const SEEN_KEY = "our-money-bell-seen";
/** 월급날은 며칠 전부터 알리나 */
const PAYDAY_AHEAD = 3;
/** 상대가 더한 공동 일정은 며칠 동안 알림 모음에 두나 */
const ADDED_DAYS = 7;
/** 콕 찌르기를 며칠 남겨 두나 */
const NUDGE_DAYS = 3;

/** at: 같은 날을 다시 눌러도 새 주소라 다시 열린다 (달력은 주소의 날짜를 한 번만 쓴다) */
const dayHref = (date: string) => `/calendar/?day=${date}&at=${Math.random().toString(36).slice(2, 8)}`;

/** 체크할 것이 아닌 다가오는 날 (월급날, 미리 알림을 켠 일정·D-day) */
interface Upcoming {
  key: string;
  date: string;
  title: string;
  sub: string;
  pill: string;
  icon: "payday" | "event" | "dday";
  person?: Person | "joint";
  planMonth?: string;
}

function daysUntil(today: string, d: string) {
  return Math.round((parseYmd(d).getTime() - parseYmd(today).getTime()) / 86_400_000);
}

/**
 * 지금(오늘이 든 가계부 달) 챙길 것.
 * - 고정: 할 일 중 "기간 동안 알림 모음에 고정"을 켠 것 — 그 기간 안이고 아직 안 끝냈으면 맨 위에
 * - 잘 나갔나요?: 자동이체·카드 자동결제인데 날짜가 지나도 체크 전인 납부 (늦은 게 아니라 확인할 일)
 * - 확인할 지출: 결제 알림으로 적어서 카드·분류 등 확인할 칸이 남은 지출 (가계부의 "확인 필요")
 * - 지난 것 / 오늘·곧: 이체·납부·카드값·정산은 3일 안, 할 일은 3일과 그 할 일의 미리 알림 중 긴 쪽 안. 월급날 전 이체는 빼고
 * - 다가오는 날: 월급날(3일 안), 미리 알림을 켠 일정·D-day(그 날 수 안)
 * - 지난주 돌아보기: 일·월·화요일에 지난주(일~토) 쓴 돈 (주마다 새 알림 하나)
 * - 새 공동 일정: 상대가 7일 안에 더한 공동 일정·할 일·D-day (새로 더한 것만 — 고친 것은 아님. 폰 푸시는 아직 없다)
 * - 콕 찔렀어요: 상대가 3일 안에 보낸 콕 찌르기(019) — 이번 달 내 월급날에 옮길 돈이 아직 남아 있을 때만
 * - 상대 공동 지출: 상대가 24시간 안에 적은 공동 지출(가져오기 빼고)을 한 줄로
 * - 예산 속도: 공동 생활비·내 용돈이 오늘까지 써도 되는 선을 넘었거나 예산을 넘었을 때 (하루에 새 알림 하나)
 */
function useAlerts() {
  const { data, today, toggleCheck, me } = useData();
  const s = data.settings;
  const month = currentMonth(s.cycle_start, today);
  const { tasks, paydays } = useTasks(month);
  return useMemo(() => {
    const p = periodOf(month, s.cycle_start);
    const todos = eventTasks(data, p.start, p.last, toggleCheck);
    const pinned = todos.filter((t) => !t.done && t.todo!.occ.event.pin && t.todo!.occ.start <= today && today <= t.todo!.occ.end);
    const pinnedKeys = new Set(pinned.map((t) => t.key));
    const near = (t: Task) => {
      if (t.done || pinnedKeys.has(t.key) || waiting(t, today) || asking(t, today) || !t.due) return false;
      if (t.todo) return daysUntil(today, t.due) <= Math.max(3, t.todo.occ.event.remind_days ?? 0);
      const st = dueState(t.due, today, false);
      return st === "overdue" || st === "soon";
    };
    const urgent = [...tasks, ...todos].filter(near).sort(byUrgency);
    const asks = tasks.filter((t) => asking(t, today)).sort(byUrgency);

    const upcoming: Upcoming[] = [];
    for (const person of ["a", "b"] as const) {
      for (const m of [month, addMonths(month, 1)]) {
        const d = paydayDate(m, s, person);
        const n = daysUntil(today, d);
        if (n < 0 || n > PAYDAY_AHEAD) continue;
        upcoming.push({ key: `payday:${person}:${d}`, date: d, title: `${nameOf(s, person)} 월급날`, sub: dateWithDay(d), pill: n === 0 ? "오늘" : `D-${n}`, icon: "payday", person, planMonth: m });
      }
    }
    for (const e of data.events) {
      if (e.todo || e.remind_days == null) continue;
      const o = nextOccurrence(e, today);
      if (!o) continue;
      const n = daysUntil(today, o.start);
      if (n < 0 || n > e.remind_days) continue;
      const when = o.start === o.end ? dateWithDay(o.start) : `${dateWithDay(o.start)}부터`;
      upcoming.push({ key: `event:${e.id}@${o.start}`, date: o.start, title: e.title, sub: [when, timeText(e), e.owner !== "joint" ? nameOf(s, e.owner) : ""].filter(Boolean).join(" · "), pill: ddayText(o, today), icon: e.dday ? "dday" : "event", person: e.owner });
    }
    upcoming.sort((a, b) => a.date.localeCompare(b.date));
    const reviews = spendingsToReview(data);
    // 지금 시각은 불러온 데이터가 바뀔 때마다 다시 본다 (그사이 7일이 지나도 다음 갱신에 빠진다)
    // eslint-disable-next-line react-hooks/purity -- 알림 모음의 "최근 7일"은 지금 시각이 기준이다
    const now = Date.now();
    const added = data.events.filter((e) => isPartnerJointAdd(e, me, now, ADDED_DAYS * 86_400_000)).sort((x, y) => (y.created_at ?? "").localeCompare(x.created_at ?? ""));
    const week = weekSummary(data, today);
    // 콕 찌르기: 이번 달 내 월급날에 옮길 돈이 남았을 때만, 가장 최근 하나
    const myLeft = paydays.find((g) => g.person === me)?.transfers.some((t) => !t.done) ?? false;
    const nudge = myLeft
      ? data.nudges.filter((n) => n.month === month && isNudgeForMe(n, me, now, NUDGE_DAYS * 86_400_000)).sort((x, y) => (y.created_at ?? "").localeCompare(x.created_at ?? ""))[0] ?? null
      : null;
    // 상대 공동 지출 (24시간)
    const jointSpends = data.spendings.filter((x) => isPartnerJointSpend(x, me, now, 86_400_000)).sort((x, y) => y.created_at.localeCompare(x.created_at));
    // 예산 속도: 공동 생활비와 내 용돈
    const pace = (["joint", me] as const).flatMap((owner) => {
      const st = owner === "joint" ? livingStatus(data, month, today) : allowanceStatus(data, month, owner, today);
      if (st.budget <= 0) return [];
      const label = owner === "joint" ? "공동 생활비" : "내 용돈";
      if (st.left < 0) return [{ owner, key: `pace:${owner}:${today}:over`, title: `${label} 예산을 ${num(-st.left)}원 넘었어요`, sub: `예산 ${num(st.budget)}원 · 쓴 돈 ${num(st.spent)}원` }];
      if (st.pace !== null && st.spent > st.pace)
        return [{ owner, key: `pace:${owner}:${today}:fast`, title: `${eul(label)} 예상보다 ${num(st.spent - st.pace)}원 더 썼어요`, sub: `남은 돈 ${num(st.left)}원${st.perDay !== null ? ` · 하루 ${num(st.perDay)}원씩 쓰면 맞아요` : ""}` }];
      return [];
    });

    return {
      week,
      pinned,
      late: urgent.filter((t) => t.due! < today),
      soon: urgent.filter((t) => t.due! >= today),
      asks,
      reviews,
      upcoming,
      added,
      nudge,
      jointSpends,
      pace,
      keys: [...(nudge ? [`nudge:${nudge.id}`] : []), ...(jointSpends.length ? [`js:${jointSpends[0].id}`] : []), ...pace.map((p) => p.key), ...added.map((e) => `added:${e.id}`), ...pinned.map((t) => t.key), ...urgent.map((t) => t.key), ...asks.map((t) => `ask:${t.key}`), ...reviews.map((x) => `rv:${x.id}`), ...upcoming.map((u) => u.key), ...(week ? [week.key] : [])],
    };
  }, [data, month, s, tasks, paydays, today, toggleCheck, me]);
}

function readSeen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

const ICON = { payday: Wallet, event: CalendarDays, dday: Heart };

/**
 * 종 — 폰은 위쪽 막대 오른쪽 톱니(설정) 옆, 데스크톱은 레일 아래 톱니 위(rail).
 * 숫자는 이 기기에서 마지막으로 연 뒤 새로 생긴 알림 수(DB 에 남기지 않는다 — 두 사람·기기마다 따로).
 * 열면 모두 본 것으로 하고, 시트 안에서 지난달 마감·할 일·이체를 바로 한다(끝내면 목록에서 스르륵 빠진다). 다가오는 날을 누르면 그 화면으로.
 */
export function BellButton({ rail = false }: { rail?: boolean }) {
  const router = useRouter();
  const { data, today, loaded, setLinkedMonth, me } = useData();
  const current = currentMonth(data.settings.cycle_start, today);
  const [budget, setBudget] = useState<BudgetBucket | null>(null);
  const a = useAlerts();
  // 지난달을 아직 마감하지 않았으면 맨 위에 (홈 카드에서 "나중에"를 눌러도 여기엔 남는다)
  const close = usePendingClose();
  // 이 기기: 폰 알림이 꺼진 앱, 앱으로 설치할 수 있는 브라우저 (고칠 때까지 남는다 — 숫자는 처음 한 번만)
  const app = useInApp();
  const notifyOff = useNotifyOn(app && appCan("remind")) === false;
  const install = useInstall();
  const device = [...(notifyOff ? ["device:notify-off"] : []), ...(install ? ["device:install"] : [])];
  const keys = [...(close ? [`close:${close.month}`] : []), ...a.keys, ...device];
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(readSeen);
  const unseen = keys.filter((k) => !seen.has(k)).length;

  const show = () => {
    // 지금 있는 것만 남겨 쌓이지 않게 — 달력 표만 먼저 온 동안은 아직 없는 알림을 지우지 않게 본 것에 더한다
    const now = new Set(loaded === "calendar" ? [...seen, ...keys] : keys);
    setSeen(now);
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...now]));
    } catch {}
    setOpen(true);
  };
  const go = (href: string, target?: string) => {
    afterSheet(() => {
      // 종의 체크·플랜 소식은 모두 한 달 살림 이야기다
      showWedding(false);
      if (target) setLinkedMonth(target, href);
      router.push(href);
    });
    setOpen(false);
  };
  const calendar = (date: string) => go(dayHref(date));
  const empty = keys.length === 0;

  const group = (title: string, tasks: Task[]) =>
    tasks.length > 0 && (
      <div className="field" key={title}>
        <h3 className="sum-h">{title}</h3>
        <div className="rows" style={{ ["--inset" as string]: "40px" }}>
          {tasks.map((t) => (
            <TaskRow key={t.key} task={t} link={{ href: taskHref(t.key), onClick: (e) => { e.preventDefault(); go(taskHref(t.key), current); } }} />
          ))}
        </div>
      </div>
    );

  return (
    <>
      <button type="button" className={rail ? "rail-btn bell" : "sq bell"} aria-haspopup="dialog" aria-label={unseen > 0 ? `알림 ${unseen}개 새로 있음` : "알림"} onClick={show}>
        <Icon icon={Bell} />
        {rail && <span className="tip">알림</span>}
        {unseen > 0 && <Badge key={unseen} count={unseen} max={9} variant="alert" />}
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="알림">
        {empty ? (
          <EmptyState
            key="empty"
            title="지금 챙길 것이 없어요"
            body="상대가 보낸 콕 찌르기, 예산 속도, 상대의 공동 지출, 상대가 더한 공동 일정, 마감하지 않은 지난달, 기한이 3일 안으로 다가온 이체·납부·할 일, 다가오는 월급날, 미리 알림을 켠 일정, 일요일마다 지난주 돌아보기, 그리고 꺼진 폰 알림·앱으로 설치 같은 이 기기 소식이 여기에 모여요."
          />
        ) : (
          <>
            {a.week && (
              <div className="field" key="week">
                <h3 className="sum-h">지난주 돌아보기</h3>
                <WeekReport w={a.week} onOpen={() => go(summaryHref(a.week!.week))} />
              </div>
            )}
            {close && (
              <div className="field" key="close">
                <h3 className="sum-h">지난달 마무리</h3>
                <div className="rows" style={{ ["--inset" as string]: "52px" }}>
                  <ListRow
                    lead={
                      <span className="alert-ic" aria-hidden="true">
                        <Icon icon={CalendarCheck} />
                      </span>
                    }
                    trail={
                      <div className="r">
                        <Button size="sm" onClick={close.close} onActionError={close.onActionError}>
                          마감하기
                        </Button>
                      </div>
                    }
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="t">{close.label}을 마감할까요?</div>
                      <div className="s">{close.summary}</div>
                    </div>
                  </ListRow>
                </div>
              </div>
            )}
            {a.nudge && (
              <div className="field" key="nudge">
                <h3 className="sum-h">콕 찔렀어요</h3>
                <div className="rows" style={{ ["--inset" as string]: "52px" }}>
                  <ListRow
                    onClick={() => go("/check/", current)}
                    lead={
                      <span className={`alert-ic ${a.nudge.created_by}`} aria-hidden="true">
                        <Icon icon={BellRing} />
                      </span>
                    }
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="t">{a.nudge.title}</div>
                      <div className="s">{iga(nameOf(data.settings, a.nudge.created_by!))} 알렸어요 · 체크에서 옮기고 체크해 주세요</div>
                    </div>
                  </ListRow>
                </div>
              </div>
            )}
            {a.pace.length > 0 && (
              <div className="field" key="pace">
                <h3 className="sum-h">예산 속도</h3>
                <div className="rows" style={{ ["--inset" as string]: "52px" }}>
                  {a.pace.map((p) => (
                    <ListRow
                      key={p.key}
                      onClick={() => {
                        afterSheet(() => setBudget(p.owner === "joint" ? "living" : "allowance"));
                        setOpen(false);
                      }}
                      lead={
                        <span className="alert-ic dday" aria-hidden="true">
                          <Icon icon={TrendingUp} />
                        </span>
                      }
                    >
                      <div style={{ minWidth: 0 }}>
                        <div className="t">{p.title}</div>
                        <div className="s">{p.sub}</div>
                      </div>
                    </ListRow>
                  ))}
                </div>
              </div>
            )}
            {a.jointSpends.length > 0 && (
              <div className="field" key="joint-spends">
                <h3 className="sum-h">상대 공동 지출</h3>
                <div className="rows" style={{ ["--inset" as string]: "52px" }}>
                  <ListRow
                    onClick={() => go("/ledger/?who=joint", current)}
                    lead={
                      <span className={`alert-ic ${a.jointSpends[0].created_by}`} aria-hidden="true">
                        <Icon icon={ReceiptText} />
                      </span>
                    }
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="t">
                        {nameOf(data.settings, a.jointSpends[0].created_by!)} 공동 지출 {a.jointSpends.length}건 · {num(a.jointSpends.reduce((x, y) => x + y.amount, 0))}원
                      </div>
                      <div className="s">
                        {a.jointSpends.slice(0, 2).map((x) => `${x.memo || "기록"} ${num(x.amount)}원`).join(" · ")}
                        {a.jointSpends.length > 2 ? ` 외 ${a.jointSpends.length - 2}건` : ""} · 24시간 안
                      </div>
                    </div>
                  </ListRow>
                </div>
              </div>
            )}
            {a.added.length > 0 && (
              <div className="field" key="added">
                <h3 className="sum-h">새 공동 일정</h3>
                <div className="rows" style={{ ["--inset" as string]: "52px" }}>
                  {a.added.map((e) => {
                    const o = nextOccurrence(e, today) ?? { start: e.start_date, end: e.end_date ?? e.start_date };
                    const when = o.start === o.end ? dateWithDay(o.start) : `${shortDate(o.start)}~${shortDate(o.end)}`;
                    return (
                      <ListRow
                        key={e.id}
                        onClick={() => calendar(o.start)}
                        lead={
                          <span className="alert-ic event joint" aria-hidden="true">
                            <Icon icon={CalendarPlus} />
                          </span>
                        }
                      >
                        <div style={{ minWidth: 0 }}>
                          <div className="t">{e.title}</div>
                          <div className="s">{[`${nameOf(data.settings, e.created_by!)} 추가`, eventKind(e), when, timeText(e)].filter(Boolean).join(" · ")}</div>
                        </div>
                      </ListRow>
                    );
                  })}
                </div>
              </div>
            )}
            {group("기간 동안 고정", a.pinned)}
            {group("지난 것", a.late)}
            {a.asks.length > 0 && (
              <div className="field" key="asks">
                <h3 className="sum-h">잘 나갔나요?</h3>
                <div className="rows" style={{ ["--inset" as string]: "52px" }}>
                  {a.asks.map((t) => {
                    const Glyph = t.item!.method === "card_auto" ? CreditCard : Repeat;
                    return (
                      <ListRow
                        key={t.key}
                        lead={
                          <span className="alert-ic" aria-hidden="true">
                            <Icon icon={Glyph} />
                          </span>
                        }
                        trail={
                          <div className="r">
                            <Button size="sm" aria-label={`${t.title} 나갔어요, 완료로 표시`} onClick={t.toggle}>
                              나갔어요
                            </Button>
                          </div>
                        }
                      >
                        <div style={{ minWidth: 0 }}>
                          <div className="t">
                            {t.title} {num(t.amount)}원
                          </div>
                          <div className="s">
                            {shortDate(t.due!)} {METHOD_LABEL[t.item!.method]} 날이 지났어요
                          </div>
                        </div>
                      </ListRow>
                    );
                  })}
                </div>
              </div>
            )}
            {a.reviews.length > 0 && (
              <div className="field" key="reviews">
                <h3 className="sum-h">확인할 지출</h3>
                <div className="rows" style={{ ["--inset" as string]: "52px" }}>
                  <ListRow
                    onClick={() => go("/ledger/all/?review=1")}
                    lead={
                      <span className="alert-ic" aria-hidden="true">
                        <Icon icon={ReceiptText} />
                      </span>
                    }
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="t">결제 알림으로 적은 지출 {a.reviews.length}건</div>
                      <div className="s">카드·분류·누구 돈을 가계부의 &quot;확인 필요&quot;에서 확인해 주세요</div>
                    </div>
                  </ListRow>
                </div>
              </div>
            )}
            {group("오늘·곧", a.soon)}
            {a.upcoming.length > 0 && (
              <div className="field" key="upcoming">
                <h3 className="sum-h">다가오는 날</h3>
                <div className="rows" style={{ ["--inset" as string]: "52px" }}>
                  {a.upcoming.map((u) => {
                    const Glyph = ICON[u.icon];
                    return (
                      <ListRow
                        key={u.key}
                        onClick={() => u.planMonth ? go("/check/", u.planMonth) : calendar(u.date)}
                        lead={
                          <span className={`alert-ic ${u.icon} ${u.person ?? ""}`} aria-hidden="true">
                            <Icon icon={Glyph} />
                          </span>
                        }
                        trail={
                          <div className="r">
                            <Tag tone={u.pill === "오늘" ? "warning" : "neutral"}>{u.pill}</Tag>
                          </div>
                        }
                      >
                        <div style={{ minWidth: 0 }}>
                          <div className="t">{u.title}</div>
                          <div className="s">{u.sub}</div>
                        </div>
                      </ListRow>
                    );
                  })}
                </div>
              </div>
            )}
            {device.length > 0 && (
              <div className="field" key="device">
                <h3 className="sum-h">이 기기</h3>
                <div className="rows" style={{ ["--inset" as string]: "52px" }}>
                  {notifyOff && (
                    <ListRow
                      lead={
                        <span className="alert-ic" aria-hidden="true">
                          <Icon icon={BellOff} />
                        </span>
                      }
                      trail={
                        <div className="r">
                          <Button size="sm" onClick={() => toApp({ type: "notify-ask" })}>
                            켜기
                          </Button>
                        </div>
                      }
                    >
                      <div style={{ minWidth: 0 }}>
                        <div className="t">폰 알림이 꺼져 있어요</div>
                        <div className="s">일정·월급날·나갈 돈 미리 알림과 아침 요약이 오지 않아요</div>
                      </div>
                    </ListRow>
                  )}
                  {install && (
                    <ListRow
                      lead={
                        <span className="alert-ic" aria-hidden="true">
                          <Icon icon={Smartphone} />
                        </span>
                      }
                      trail={
                        <div className="r" style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <Button size="sm" onClick={() => install.install()}>
                            설치
                          </Button>
                          <IconButton icon={X} label="설치 안내 닫기" onClick={install.dismiss} />
                        </div>
                      }
                    >
                      <div style={{ minWidth: 0 }}>
                        <div className="t">홈 화면에 앱으로 설치</div>
                        <div className="s">주소창 없이 앱처럼 바로 열려요</div>
                      </div>
                    </ListRow>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </Sheet>
      {budget && <BudgetSheet open status={budget === "living" ? livingStatus(data, current, today) : allowanceStatus(data, current, me, today)} bucket={budget} month={current} onOpenChange={() => setBudget(null)} />}
    </>
  );
}
