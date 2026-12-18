"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, X } from "lucide-react";
import { Icon } from "./ds/Icon";
import { still, useMorphFlip } from "./Morph";
import { OPEN_BELL_EVENT, useAlertFeed, type FeedItem } from "./Bell";
import { TogetherRecapSheet } from "./TogetherRecap";

/** 홈에서 닫은 알림 — 이 기기에만. 알림함의 '읽음'·실제 처리와는 따로다 */
const HIDDEN_KEY = "our-money-home-alert-hidden";
/** 이만큼(px) 넘게 옆으로 밀어야 다음·이전 알림 */
const SWIPE_PX = 42;

/** 다른 화면에서 처리하고 돌아와도 보던 자리에서 이어 간다 (이 기기·이 화면에서만) */
let lastAt: { key: string | null; i: number } = { key: null, i: 0 };

function readHidden(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

/**
 * 집 바로 아래 알림 한 장 (없으면 자리도 없다). 알림함과 같은 원본(useAlertFeed)에서 닫지 않은 것만 하나씩 보인다.
 * 본문을 누르면 그 일을 하는 곳으로, 1 / N 을 누르거나 옆으로 밀면 다음 건, ×는 홈에서만 닫기. 저절로 넘기지 않는다.
 * 처리하고 돌아오면 그 건은 원본에서 빠져 같은 자리의 다음 건이 들어온다.
 */
export function HomeAlert() {
  const router = useRouter();
  const feed = useAlertFeed();
  const [hidden, setHidden] = useState(readHidden);
  const items = feed.filter((f) => !hidden.includes(f.key));
  const [at, setAtState] = useState(lastAt);
  const setAt = (v: { key: string | null; i: number }) => {
    lastAt = v;
    setAtState(v);
  };
  const [recap, setRecap] = useState<string | null>(null);
  const [recapOpen, setRecapOpen] = useState(false);
  const found = items.findIndex((f) => f.key === at.key);
  // 보던 건이 처리·닫기로 빠지면 같은 자리(없으면 마지막)의 건으로 이어 간다
  const i = found >= 0 ? found : Math.min(at.i, items.length - 1);
  const item: FeedItem | undefined = items[i];

  const text = useRef<HTMLSpanElement>(null);
  const dir = useRef(0);
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);
  const swiped = useRef(false);
  // 닫기는 이 컴포넌트 상태만 바꿔 바깥 Morph 가 다시 그려지지 않는다 — 바꾸기 전 자리를 재 두고 빈자리 메우기를 건다
  const flip = useMorphFlip();
  // 내용이 바뀌면 글만 12px 옆에서 들어온다 (카드·높이는 그대로)
  useLayoutEffect(() => {
    const d = dir.current;
    dir.current = 0;
    if (!d || still()) return;
    text.current?.animate([{ opacity: 0, transform: `translateX(${12 * d}px)` }, { opacity: 1, transform: "none" }], { duration: 220, easing: "ease-out" });
  }, [item?.key]);

  if (!item) return null;

  const turn = (d: 1 | -1) => {
    if (items.length < 2) return;
    const n = (i + d + items.length) % items.length;
    dir.current = d;
    setAt({ key: items[n].key, i: n });
  };
  const hide = () => {
    const next = [...hidden.filter((k) => feed.some((f) => f.key === k)), item.key];
    dir.current = 1;
    flip(() => {
      setHidden(next);
      setAt({ key: null, i });
    });
    try {
      localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    } catch {}
  };
  const open = () => {
    const act = item.act;
    if ("href" in act) router.push(act.href);
    else if ("bell" in act) window.dispatchEvent(new Event(OPEN_BELL_EVENT));
    else {
      setRecap(act.recap);
      setRecapOpen(true);
    }
  };

  return (
    <div
      className="home-alert"
      // 옆으로 밀기는 알림 넘기기 몫 — 달 넘기기(PageMotion)가 가져가지 않게
      data-no-swipe=""
      onPointerDown={(e) => {
        swiped.current = false;
        if (e.pointerType !== "mouse") swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        const g = swipe.current;
        swipe.current = null;
        if (!g || g.id !== e.pointerId) return;
        const dx = g.x - e.clientX;
        if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) <= Math.abs(g.y - e.clientY)) return;
        swiped.current = true;
        turn(dx > 0 ? 1 : -1);
      }}
      onPointerCancel={() => (swipe.current = null)}
      onClickCapture={(e) => {
        // 밀어서 넘긴 손가락이 본문을 누른 것으로 이어지지 않게
        if (swiped.current) e.stopPropagation();
      }}
    >
      <button type="button" className="home-alert-read" onClick={open}>
        <span className="home-alert-ic" aria-hidden="true">
          <Icon icon={Bell} />
        </span>
        <span ref={text} className="home-alert-text" aria-live="polite">
          <b>{item.title}</b>
          <small>{item.sub}</small>
        </span>
      </button>
      {items.length > 1 && (
        <button type="button" className="home-alert-count" aria-label={`다음 알림 (${items.length}개 중 ${i + 1}번째)`} onClick={() => turn(1)}>
          {i + 1} / {items.length}
        </button>
      )}
      <button type="button" className="home-alert-hide" aria-label="이 알림 홈에서 닫기" onClick={hide}>
        <Icon icon={X} />
      </button>
      {recap && <TogetherRecapSheet month={recap} open={recapOpen} onOpenChange={setRecapOpen} />}
    </div>
  );
}
