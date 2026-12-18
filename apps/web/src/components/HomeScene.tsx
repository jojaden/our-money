"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Sheet } from "./ds/Sheet";
import { Button } from "./ds/Button";
import { afterSheet } from "./ds/Layer";
import { useTween } from "./ds/Progress";
import { ListRow } from "./ds/ListRow";
import { BudgetCard } from "./BudgetCard";
import { HeadAction } from "./MonthHeader";
import { MiniCard } from "./pass";
import { Money } from "./ui";
import { still } from "./Morph";
import { SCENE_ART } from "./homeSceneArt";
import { useData } from "@/lib/store";
import { allowanceStatus, cardBills, livingStatus, monthRow, nameOf, periodOf, periodProgress } from "@/lib/calc";
import { monthLabel, num, shortDate } from "@/lib/format";
import { dateText, dayPart, msToNextPart, type DayPart } from "@/lib/today";
import { SETTLE_MS, SLOP_PX, dotAt, faceAt, mod, releaseSpeed, releaseStep, settleAt, wrap } from "@/lib/carousel";

/**
 * 화면은 데이터가 준비된 뒤(Shell 의 LoadingScreen 다음)에만 그려져 첫 렌더에서 기기 시각을 읽어도 hydration 과 어긋나지 않는다.
 * 다시 들어올 때(앱 복귀)와 06·18시 경계에서만 바꾼다(멈춰 있는 동안 반복 움직임 없음).
 */
function useDayPart(): DayPart {
  const [part, setPart] = useState<DayPart>(() => dayPart(new Date()));
  useEffect(() => {
    let timer = 0;
    const sync = () => {
      const now = new Date();
      setPart(dayPart(now));
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, msToNextPart(now) + 1000);
    };
    const onShow = () => document.visibilityState === "visible" && sync();
    sync();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, []);
  return part;
}

const FACES = 3;
/** 다른 탭에 다녀와도 보던 금액으로 돌아온다 (이 기기·이 화면에서만) */
let lastFace = 0;

type Drag = { id: number; x: number; y: number; last: number; time: number; speed: number; width: number; base: number; active: boolean };

/**
 * 큰 금액 하나의 숫자 칸 — 같은 뜻의 값이 바뀌면 지금 보이는 값에서 dur-value 로 이어 가고(useTween),
 * key 가 바뀌면(달·초과 여부) 세지 않고 바로 바꾼다. 화면 읽기는 옆의 sr-only 최종값만 읽는다.
 */
function useFigure(key: string, value: number | null) {
  const ref = useRef<HTMLSpanElement>(null);
  const v = value ?? 0;
  useTween(key, [v], [v], ([x]) => {
    const el = ref.current;
    if (!el || value === null) return;
    const text = num(Math.round(x));
    // 글자가 바뀐 때만 고친다. 큰 글자에서 넘치지 않게 쉼표 뒤에만 줄바꿈 자리를 둔다 (BudgetCard 와 같은 방식)
    if (el.dataset.v === text) return;
    el.dataset.v = text;
    el.replaceChildren(...text.split(",").flatMap((g, i) => (i ? [",", document.createElement("wbr"), g] : [g])));
  });
  return ref;
}

/**
 * 홈 머리 — 한 채와 평원 위에 금액 하나만 크게 둔다(docs/design-system/components/HomeScene).
 * 남은 공동 생활비 → 내 남은 용돈 → 이번 달 카드값을 좌우로 넘긴다(점 세 개). 누르면 그 금액의 상세 시트.
 * 넘기는 동안은 이름표·금액·점만 transform·opacity 로 움직이고 React 는 멈춘 뒤에만 다시 그린다.
 */
export function HomeScene() {
  const { data, month, today, me } = useData();
  const part = useDayPart();
  const router = useRouter();
  const s = data.settings;
  const cycle = s.cycle_start;

  const living = livingStatus(data, month, today);
  const allowance = allowanceStatus(data, month, me, today);
  const cardDue = cardBills(data, month).reduce((sum, b) => sum + b.dueAmount, 0);
  const myName = nameOf(s, me);
  const prog = periodProgress(month, cycle, today);
  const faces = [
    { caption: living.left < 0 ? "공동 생활비 초과" : "남은 공동 생활비", value: Math.abs(living.left) as number | null, key: `living-${month}-${living.left < 0 ? "over" : "left"}` },
    allowance.budget > 0
      ? { caption: allowance.left < 0 ? `${myName}의 용돈 초과` : `${myName}의 남은 용돈`, value: Math.abs(allowance.left) as number | null, key: `allow-${me}-${month}-${allowance.left < 0 ? "over" : "left"}` }
      : { caption: `${myName}의 용돈`, value: null, key: `allow-${me}-${month}-none` },
    { caption: `${prog.state === "current" ? "이번 달" : monthLabel(month)} 카드값`, value: cardDue as number | null, key: `cards-${month}` },
  ];
  const fig0 = useFigure(`scene-${faces[0].key}`, faces[0].value);
  const fig1 = useFigure(`scene-${faces[1].key}`, faces[1].value);
  const fig2 = useFigure(`scene-${faces[2].key}`, faces[2].value);
  const figs = [fig0, fig1, fig2];

  const last = periodOf(month, cycle).last;
  const when =
    prog.state === "current"
      ? `${dateText(last)}까지 ${prog.daysLeft}일 남음`
      : prog.state === "past"
        ? `${dateText(last)}에 끝난 달${monthRow(data, month)?.closed_at ? " · 마감" : ""}`
        : `${dateText(periodOf(month, cycle).start)}부터`;

  // 풍경 색은 <html data-scene> 에서 고른다 — 위쪽 막대도 같은 하늘 위에 있어 같은 글자색을 읽는다(밝은 테마의 밤 하늘). 첫 그림 전에 둔다
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.scene = part;
    return () => {
      delete root.dataset.scene;
    };
  }, [part]);

  const [face, setFace] = useState(lastFace);
  const [sheet, setSheet] = useState<number | null>(null);
  // 닫히는 동안 내용이 바뀌지 않게 마지막으로 연 시트를 따로 둔다
  const [shown, setShown] = useState(0);
  // 넘겨서 바뀐 금액만 화면 읽기에 알린다 (값이 바뀌는 것은 알리지 않는다)
  const [said, setSaid] = useState<number | null>(null);

  const stage = useRef<HTMLDivElement>(null);
  const pos = useRef(lastFace);
  const settled = useRef(lastFace);
  const frame = useRef(0);
  const drag = useRef<Drag | null>(null);
  const mute = useRef(false);

  const draw = useCallback((x: number) => {
    pos.current = x;
    const el = stage.current;
    if (!el) return;
    el.querySelectorAll<HTMLElement>(".scene-face").forEach((node, j) => {
      const f = faceAt(j, x, FACES);
      node.style.opacity = String(f.opacity);
      node.style.transform = `translate3d(${f.shift}%,0,0) scale(${f.scale})`;
      (node.firstElementChild as HTMLElement).style.transform = `translateX(${f.caption}px)`;
    });
    el.querySelectorAll<HTMLElement>(".scene-dots i").forEach((dot, j) => {
      const d = dotAt(j, x, FACES);
      dot.style.transform = `scaleX(${d.stretch})`;
      dot.style.opacity = String(d.opacity);
    });
  }, []);

  const settle = useCallback(
    (dest: number, velocity = 0) => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      const delta = pos.current - dest;
      const finish = () => {
        frame.current = 0;
        const i = mod(dest, FACES);
        // 보이지 않게 된 금액에 초점이 남지 않게 — 키보드로 넘겼으면 새 금액으로 옮긴다
        const focused = stage.current?.querySelector(".scene-faces")?.contains(document.activeElement);
        draw(i);
        lastFace = i;
        if (settled.current !== i) setSaid(i);
        settled.current = i;
        setFace(i);
        if (focused) requestAnimationFrame(() => stage.current?.querySelectorAll<HTMLElement>(".scene-face")[i]?.focus({ preventScroll: true }));
      };
      if (still() || Math.abs(delta) < 0.001) return finish();
      const begin = performance.now();
      const tick = (now: number) => {
        const t = Math.max(0, now - begin);
        if (t >= SETTLE_MS || !stage.current?.isConnected) return finish();
        draw(settleAt(t / 1000, dest, delta, velocity));
        frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    },
    [draw],
  );
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const onDown = (e: React.PointerEvent) => {
    mute.current = false;
    if (e.button !== 0 || !e.isPrimary || (e.target as Element).closest(".scene-dots")) return;
    // 화면 가장자리는 시스템 뒤로 가기 몸짓 몫
    if (e.pointerType !== "mouse" && (e.clientX < 20 || e.clientX > window.innerWidth - 20)) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, last: e.clientX, time: e.timeStamp, speed: 0, width: stage.current?.offsetWidth || 390, base: pos.current, active: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = g.x - e.clientX;
    if (!g.active) {
      const dy = g.y - e.clientY;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP_PX) return;
      // 세로가 먼저면 스크롤 몫 — 손가락을 놓을 때까지 다시 잡지 않는다
      if (Math.abs(dx) < Math.abs(dy)) {
        drag.current = null;
        return;
      }
      g.active = true;
      mute.current = true;
      // 정착 중에 다시 잡으면 지금 보이는 자리에서 이어 간다
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      g.base = pos.current;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    const dt = e.timeStamp - g.time;
    if (dt > 0) g.speed = 0.6 * g.speed + (0.4 * (g.last - e.clientX)) / dt;
    g.last = e.clientX;
    g.time = e.timeStamp;
    if (!still()) draw(g.base + dx / g.width);
  };
  const onUp = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    drag.current = null;
    if (!g.active) return;
    const v = releaseSpeed(g.speed, e.timeStamp - g.time);
    const step = releaseStep(g.x - g.last, g.width, v, e.type === "pointercancel");
    settle(Math.round(g.base) + step, Math.max(-4, Math.min(4, (1000 * v) / g.width)));
  };

  const open = (i: number) => {
    setShown(i);
    setSheet(i);
  };
  const toLedger = () => {
    // 시트가 쌓은 뒤로가기 기록이 빠진 뒤에 옮긴다 (먼저 옮기면 그 뒤로가기가 가계부를 되돌린다)
    afterSheet(() => router.push("/ledger"));
    setSheet(null);
  };
  const told = said === null ? null : faces[said];

  return (
    <header className="page-head home-scene" data-month-head="">
      <h1 className="sr-only">{monthLabel(month)}</h1>
      {/* 금액과 풍경을 좌우로 끌면 금액이 넘어간다 — 달 넘기기(PageMotion)는 이 아래 내용에서만 */}
      <div className="scene-over" data-no-swipe="" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <div className="scene-sky">
          <div
            ref={stage}
            className="scene-stage"
            role="group"
            aria-label="금액 선택"
            onKeyDown={(e) => {
              if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
              e.preventDefault();
              settle(Math.round(pos.current) + (e.key === "ArrowLeft" ? -1 : 1));
            }}
            onClickCapture={(e) => {
              // 끌고 난 뒤의 클릭, 정착 중의 클릭은 상세를 열지 않는다 (키보드 Enter 는 detail 0)
              if (((mute.current && e.detail) || frame.current) && (e.target as Element).closest(".scene-faces")) {
                e.preventDefault();
                e.stopPropagation();
              }
            }}
          >
            {/* 위쪽 막대 유리의 기준: 이름표 줄이 막대 밑으로 지나가면 유리 (움직이는 금액 칸이 아니라 고정된 자리) */}
            <i className="scene-edge" aria-hidden="true" />
            <div className="scene-faces">
              {faces.map((f, j) => {
                const at = faceAt(j, face, FACES);
                return (
                  <button
                    key={j}
                    type="button"
                    className="scene-face"
                    aria-haspopup="dialog"
                    aria-hidden={j !== face}
                    tabIndex={j === face ? 0 : -1}
                    style={{ opacity: at.opacity, transform: `translate3d(${at.shift}%,0,0) scale(${at.scale})` }}
                    onClick={() => open(j)}
                  >
                    <span className="scene-label" style={{ transform: `translateX(${at.caption}px)` }}>
                      {f.caption}
                    </span>
                    {f.value === null ? (
                      <span className="scene-fig scene-none">정하지 않았어요</span>
                    ) : (
                      <span className="scene-fig">
                        <span className="sr-only">{num(f.value)}원</span>
                        <span aria-hidden="true">
                          <span ref={figs[j]} />
                          <span className="won">원</span>
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="scene-dots">
              {faces.map((f, j) => {
                const d = dotAt(j, face, FACES);
                return (
                  <button key={j} type="button" aria-label={f.caption} aria-pressed={j === face} onClick={() => settle(Math.round(pos.current + wrap(j - pos.current, FACES)))}>
                    <i style={{ transform: `scaleX(${d.stretch})`, opacity: d.opacity }} />
                  </button>
                );
              })}
            </div>
            <span className="sr-only" aria-live="polite">
              {told && `${told.caption} ${told.value === null ? "정하지 않음" : `${num(told.value)}원`}`}
            </span>
          </div>
        </div>
        <svg className="scene-art" viewBox="0 0 390 124" preserveAspectRatio="xMidYMax slice" aria-hidden="true" dangerouslySetInnerHTML={{ __html: SCENE_ART }} />
      </div>
      <HeadAction />
      <Sheet
        open={sheet !== null}
        onOpenChange={(v) => !v && setSheet(null)}
        title={shown === 0 ? "공동 생활비" : shown === 1 ? `${myName} 용돈` : "카드값"}
        headerAction={
          shown === 0 ? (
            <Button variant="plain" size="sm" onClick={toLedger}>
              가계부
            </Button>
          ) : undefined
        }
      >
        {shown === 0 && (
          <>
            <p className="help scene-period">{when}</p>
            <BudgetCard id="living-h" bucket="living" title={`${monthLabel(month)} 예산`} status={living} />
          </>
        )}
        {shown === 1 && (
          <BudgetCard
            id="allow-h"
            bucket="allowance"
            title={`${monthLabel(month)} ${myName} 용돈`}
            status={allowance}
            link={{ href: "/plan", label: "플랜" }}
            empty={<>플랜에 {myName} 용돈 항목이 없어요. 플랜 → 용돈 추가에서 금액을 정하면 내 지출이 여기서 빠져요.</>}
          />
        )}
        {shown === 2 && <CardBillList month={month} />}
      </Sheet>
    </header>
  );
}

/** 카드별 이번 달 결제분과 다음 결제분 — 홈 금액 '이번 달 카드값'의 상세 */
function CardBillList({ month }: { month: string }) {
  const { data } = useData();
  const bills = cardBills(data, month).filter((b) => b.dueAmount > 0 || b.usingAmount > 0);
  if (bills.length === 0) return <p className="empty">이번 달에 결제할 카드값이 없어요.</p>;
  return (
    <div className="rows">
      {bills.map((b) => (
        <ListRow
          key={b.card.id}
          lead={<MiniCard account={b.card} />}
          trail={
            <div className="r">
              <Money value={b.dueAmount} />
              <div className="s">
                {/* 이용기간 카드는 기간이 이미 끝났을 수 있어 '쓰는 중'이 아니라 다음 결제분 */}
                {b.usage ? "다음 결제" : "쓰는 중"} <Money value={b.usingAmount} />
              </div>
            </div>
          }
        >
          <div style={{ minWidth: 0 }}>
            <div className="t">{b.card.name}</div>
            <div className="s">
              {b.dueDate ? `${Number(b.dueDate.slice(5, 7))}/${Number(b.dueDate.slice(8))} 결제` : "결제일 미지정"}
              {b.usage ? ` · ${shortDate(b.usage.start)}~${shortDate(b.usage.last)} 사용분` : b.billing ? ` · ${b.billing.name}` : ""}
            </div>
          </div>
        </ListRow>
      ))}
    </div>
  );
}
