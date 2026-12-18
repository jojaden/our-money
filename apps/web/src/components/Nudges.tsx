"use client";

import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { Icon } from "./ds/Icon";
import { useData } from "@/lib/store";
import { Morph, still, tokens } from "./Morph";
import { useSwipeDismiss } from "./swipeDismiss";
import { Card } from "@/components/ds/Card";

/** 홈 맨 위 알림 하나 — 색은 상태 알약과 같은 네 가지 (docs/design-system/components/Nudges) */
export interface Nudge {
  /** 알림 종류 — 앱에서 한 번 뜬 종류는 탭을 다시 열어도 다시 뜨는 움직임 없이 그대로 있다 */
  key: string;
  /** 눌러도 사라지지 않는다(기한 넘긴 일처럼 끝낼 때까지 알아야 하는 것). 없으면 한 번 누르면 이 기기에서 사라진다 */
  sticky?: boolean;
  tone: "negative" | "warning" | "positive" | "neutral";
  icon: LucideIcon;
  /** 누르면 갈 화면. 없으면 버튼으로 그리고 onClick 만 한다(같은 화면에서 시트를 여는 알림) */
  href?: string;
  /** 누를 때 더 할 일 (보는 달 바꾸기 등) */
  onClick?: () => void;
  text: React.ReactNode;
}

/** 이미 뜬 알림 종류 (앱을 켜 둔 동안) */
const played = new Set<string>();

/** 눌러 본 알림 — 이 기기에 남겨 다시 띄우지 않는다(최근 100개) */
const SEEN_KEY = "our-money-nudges-seen";
let seen: string[] | null = null;
function seenList(): string[] {
  if (seen) return seen;
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
    seen = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    seen = [];
  }
  return seen;
}
function markSeen(key: string) {
  const next = [key, ...seenList().filter((k) => k !== key)].slice(0, 100);
  seen = next;
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(next));
  } catch {
    // 저장이 막혀도 이번 실행 동안은 숨긴다
  }
}

/** 밀어서 닫은 알림 — 끝낼 때까지 남는 알림(sticky)은 기기에 남기지 않고 이번 실행 동안만 숨긴다(앱을 다시 열면 다시 뜬다) */
const hidden = new Set<string>();
function unmarkSeen(key: string) {
  const next = seenList().filter((k) => k !== key);
  seen = next;
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(next));
  } catch {
    // 저장이 막혀도 이번 실행 동안은 되돌린다
  }
}

/** 알림이 하나씩 도착하는 간격과 첫 알림까지의 기다림 (ms) */
const FIRST = 250;
const NEXT = 700;

/**
 * 토스 알림처럼 하나씩 도착하는 알림 카드들.
 * items 는 중요한 순(맨 위가 가장 중요). 덜 중요한 것부터 차례로 도착해, 새 알림은 맨 위에 작은 크기에서 커지며 나타나고
 * 먼저 와 있던 알림은 그만큼 아래로 내려간다(Morph 의 FLIP). 그래서 다 도착하면 가장 중요한 알림이 맨 위에 있다.
 * 눌러 본 알림은 이 기기에서 다시 띄우지 않는다(sticky 는 빼고). 같은 일이 다시 생기면 키가 달라 다시 뜬다.
 * 눌러 보지 않아도 옆으로 밀면(또는 초점이 오면 보이는 닫기 버튼) 같은 상태로 닫힌다 — 토스트의 되돌리기로 다시 띄운다.
 * sticky 는 밀어도 이번 실행 동안만 숨는다. 움직임 줄이기면 모두 바로 보인다.
 */
export function Nudges({ items: all }: { items: Nudge[] }) {
  const { toast } = useData();
  const [fresh, setFresh] = useState<string[]>([]);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const items = all.filter((n) => (n.sticky ? !hidden.has(n.key) : !seenList().includes(n.key)));
  const sig = items.map((n) => n.key).join("|");

  useEffect(() => {
    const queue = (sig ? sig.split("|") : []).reverse().filter((k) => !played.has(k));
    if (queue.length === 0) return;
    const calm = still();
    const timers = queue.map((k, i) =>
      window.setTimeout(
        () => {
          played.add(k);
          setFresh((f) => [...f, k]);
        },
        calm ? 0 : FIRST + i * NEXT,
      ),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [sig]);

  const close = (n: Nudge) => {
    if (n.sticky) hidden.add(n.key);
    else markSeen(n.key);
    redraw();
    toast("알림을 닫았어요", () => {
      if (n.sticky) hidden.delete(n.key);
      else unmarkSeen(n.key);
      redraw();
    });
  };

  const shown = items.filter((n) => played.has(n.key) || fresh.includes(n.key));
  return (
    <Morph className="nudges" track=":scope > *" enter={false}>
      {shown.map((n) => (
        <NudgeCard key={n.key} n={n} grow={fresh.includes(n.key)} onOpen={n.sticky ? undefined : () => markSeen(n.key)} onClose={() => close(n)} />
      ))}
    </Morph>
  );
}

/** 작게 → 크게: 카드와 글이 한 덩어리로 작은 크기에서 커지며 나타난다(살짝 넘쳤다가 제자리). transform·opacity 만 움직여 합성만 한다 */
function NudgeCard({ n, grow, onOpen, onClose }: { n: Nudge; grow: boolean; onOpen?: () => void; onClose: () => void }) {
  const [box, dismiss, bind] = useSwipeDismiss<HTMLDivElement>(onClose);
  const el = useRef<HTMLAnchorElement & HTMLButtonElement>(null);
  const once = useRef(grow);
  useLayoutEffect(() => {
    const card = el.current;
    if (!once.current || !card || still()) return;
    once.current = false;
    card.animate(
      [
        { transform: "scale(0.2)", opacity: 0 },
        { transform: "scale(1.03)", opacity: 1, offset: 0.65 },
        { transform: "none", opacity: 1 },
      ],
      { duration: tokens().move, easing: tokens().drawer },
    );
  }, []);
  const Glyph = n.icon;
  const open = () => {
    onOpen?.();
    n.onClick?.();
  };
  const inner = (
    <>
      <span className="ic" aria-hidden="true">
        <Icon icon={Glyph} />
      </span>
      <span className="t">{n.text}</span>
      <Icon icon={ChevronRight} className="chev" />
    </>
  );
  // 닫기 버튼은 링크·버튼 안에 둘 수 없어 옆에 둔다 — 평소엔 숨기고 초점이 오면 보인다. 밀기는 상자(wrap)가 받는다
  return (
    <div ref={box} className="nudge-wrap" data-no-swipe {...bind}>
      {n.href ? (
        <Card as={Link} className={`nudge ${n.tone}`} ref={el} href={n.href} draggable={false} onClick={open}>
          {inner}
        </Card>
      ) : (
        <Card as="button" className={`nudge ${n.tone}`} ref={el} type="button" onClick={open}>
          {inner}
        </Card>
      )}
      <button type="button" className="nudge-x" onClick={() => dismiss()}>
        닫기
      </button>
    </div>
  );
}
