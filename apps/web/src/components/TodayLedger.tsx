"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useData } from "@/lib/store";
import type { Person } from "@/lib/types";
import { nameOf } from "@/lib/calc";
import { spendingVisual } from "@/lib/categories";
import { num } from "@/lib/format";
import { LANDED_EVENT, SAVING_EVENT, UNSAVED_EVENT, shouldLand, todayByPayer, type Landing, type PayerDay } from "@/lib/today";
import { Money } from "./ui";
import { CatGlyph } from "./CatGlyphs";
import { Icon } from "./ds/Icon";
import { PersonMark } from "./ds/PersonMark";
import { Sheet } from "./ds/Sheet";
import { EmptyState } from "./ds/EmptyState";
import { useAnyLayerOpen } from "./ds/Layer";
import { useTween } from "./ds/Progress";
import { still } from "./Morph";
import { SpendRow, bucketOf } from "./SpendRow";

const PEOPLE: Person[] = ["a", "b"];
type Who = Person | "all";

/** 기록지 한 장이 내려오는 시간 — receipt 시안: 0~21% 나타남, 21~54% 금액 확인, 그 뒤 장부 안으로 */
const PAPER_MS = 800;
/** 마지막 이만큼 동안 그 면만 5px 눌렸다 돌아온다 */
const PRESS_MS = 260;

/** 면이 위쪽 막대와 하단 메뉴 사이에 다 보이나 — 안 보이면 굴려서 보여 주지 않고 값만 바꾼다 */
function inView(el: Element) {
  const r = el.getBoundingClientRect();
  const top = document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0;
  const nav = document.querySelector(".navbar")?.getBoundingClientRect().top ?? innerHeight;
  return r.top >= top && r.bottom <= Math.min(innerHeight, nav);
}

/** 기록지가 '금액 확인'을 지나 장부 안으로 들어가기 시작하는 때 — 이때 그 면의 숫자를 놓아 dur-value 로 이어 간다 */
const RELEASE_AT = 0.54;
/** 저장 결과가 이만큼(ms) 안 오면 붙잡은 숫자를 그냥 놓는다 — 시트 닫힘(약 0.4초)과 보통의 저장 왕복을 넘기지 않게 */
const HOLD_MAX = 1500;

type Held = Partial<Record<Person, PayerDay>>;

/**
 * 방금 저장한 오늘 지출이 그 결제자 면으로 들어가는 기록지.
 * 데이터는 저장과 함께 바로 바뀌지만(낙관적 반영), 그 면에 보이는 금액·건수·최근 항목은 보내기 직전 값으로 잠깐 붙잡았다가
 * 기록지가 들어오는 순간 놓는다 — 손 → 기록지 → 장부 숫자가 한 동작으로 이어진다. 저장이 안 되면(보관·거절) 바로 놓고 기록지는 없다.
 * 시트가 다 내려간 뒤 한 번만, 면이 화면에 다 보일 때만. 겹쳐 오면(연속 입력) 새로 띄우지 않는다.
 */
function useLanding(today: string, days: Record<Person, PayerDay>) {
  const box = useRef<HTMLDivElement>(null);
  const layerOpen = useAnyLayerOpen();
  const [held, setHeld] = useState<Held>({});
  const now = useRef(days);
  useLayoutEffect(() => {
    now.current = days;
  });
  const waiting = useRef<Landing | null>(null);
  const holding = useRef(new Map<string, { payer: Person; timer: number }>());
  const seen = useRef(new Set<string>());
  const busy = useRef(false);

  useEffect(() => {
    const release = (id: string) => {
      const h = holding.current.get(id);
      if (!h) return;
      window.clearTimeout(h.timer);
      holding.current.delete(id);
      setHeld((v) => ({ ...v, [h.payer]: undefined }));
    };
    const sideOf = (payer: Person) => box.current?.querySelector<HTMLElement>(`[data-payer="${payer}"]`) ?? null;
    const fly = (l: Landing) => {
      const side = sideOf(l.payer);
      if (!side || !inView(side)) return release(l.id);
      busy.current = true;
      const paper = document.createElement("span");
      paper.className = "ledger-paper";
      paper.setAttribute("aria-hidden", "true");
      const what = document.createElement("span");
      what.textContent = l.memo;
      paper.append(what, `${num(l.amount)}원`);
      side.append(paper);
      side.querySelector(".ledger-body")?.animate([{ transform: "none" }, { transform: "translateY(5px)", offset: 0.6 }, { transform: "none" }], { duration: PRESS_MS, delay: PAPER_MS - PRESS_MS, easing: "ease-out" });
      const a = paper.animate(
        [
          { transform: "translateY(-161px) rotate(-10deg) scale(.82)", opacity: 0 },
          { transform: "translateY(-123px) rotate(-5deg)", opacity: 1, offset: 0.21, easing: "ease-out" },
          { transform: "translateY(-110px) rotate(-3deg)", offset: RELEASE_AT, easing: "cubic-bezier(.45,0,.25,1)" },
          { transform: "translateY(4px)", opacity: 1 },
        ],
        { duration: PAPER_MS, easing: "linear" },
      );
      const t = window.setTimeout(() => release(l.id), PAPER_MS * RELEASE_AT);
      const done = () => {
        window.clearTimeout(t);
        release(l.id);
        paper.remove();
        busy.current = false;
      };
      a.finished.then(done, done);
    };
    // 시트가 완전히 내려가(.sheet 가 없어지면) 띄운다 — 1.2초 넘게 걸리면 숫자만 놓는다
    const start = () => {
      const l = waiting.current;
      if (!l) return;
      const t0 = performance.now();
      const wait = () => {
        if (waiting.current !== l) return;
        if (document.querySelector(".sheet")) {
          if (performance.now() - t0 < 1200) requestAnimationFrame(wait);
          else {
            waiting.current = null;
            release(l.id);
          }
          return;
        }
        waiting.current = null;
        fly(l);
      };
      requestAnimationFrame(wait);
    };
    const onSaving = (e: Event) => {
      const l = (e as CustomEvent<Landing>).detail;
      const side = sideOf(l.payer);
      if (!side || !inView(side) || holding.current.size || !shouldLand(l, today, seen.current, busy.current || waiting.current !== null, still())) return;
      const snap = now.current[l.payer];
      holding.current.set(l.id, { payer: l.payer, timer: window.setTimeout(() => release(l.id), HOLD_MAX) });
      setHeld((v) => ({ ...v, [l.payer]: snap }));
    };
    const onLanded = (e: Event) => {
      const l = (e as CustomEvent<Landing>).detail;
      if (!holding.current.has(l.id) || !shouldLand(l, today, seen.current, busy.current || waiting.current !== null, still())) return release(l.id);
      seen.current.add(l.id);
      waiting.current = l;
      if (!layerOpen) start();
    };
    const onUnsaved = (e: Event) => release((e as CustomEvent<{ id: string }>).detail.id);
    // 시트가 닫히면(layerOpen 이 꺼지면) 기다리던 기록지를 띄운다 — 다음 프레임에서
    if (!layerOpen) requestAnimationFrame(start);
    window.addEventListener(SAVING_EVENT, onSaving);
    window.addEventListener(LANDED_EVENT, onLanded);
    window.addEventListener(UNSAVED_EVENT, onUnsaved);
    return () => {
      window.removeEventListener(SAVING_EVENT, onSaving);
      window.removeEventListener(LANDED_EVENT, onLanded);
      window.removeEventListener(UNSAVED_EVENT, onUnsaved);
    };
  }, [today, layerOpen]);
  return { box, held };
}

/** 장부 금액 — 같은 사람의 오늘 합계가 바뀌면 지금 보이는 값에서 dur-value 로 한 번 이어 간다(날이 바뀌면 세지 않는다) */
function LedgerFig({ payer, today, total }: { payer: Person; today: string; total: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useTween(`ledger-${payer}-${today}`, [total], [total], ([v]) => {
    const el = ref.current;
    const text = num(Math.round(v));
    if (!el || el.dataset.v === text) return;
    el.dataset.v = text;
    // 좁은 면·큰 글자에서는 쉼표 뒤에서만 줄을 바꾼다
    el.replaceChildren(...text.split(",").flatMap((g, i) => (i ? [",", document.createElement("wbr"), g] : [g])));
  });
  return (
    <span className="ledger-fig money">
      <span className="sr-only">{num(total)}원</span>
      <span aria-hidden="true">
        <span ref={ref} />원
      </span>
    </span>
  );
}

/**
 * 오늘 쓴 돈 — 두 사람이 한 장부의 양쪽 면을 나눠 쓴다(docs/design-system/components/TodayLedger).
 * 결제한 사람 기준 금액과 가장 최근 항목·건수만 두고 비율·순위는 두지 않는다. 면을 누르면 그 사람의 오늘 내역, 합계를 누르면 두 사람 모두.
 * 대표 금액(남은 공동 생활비)에서 이 합계를 다시 빼지 않는다 — 결제자 합계에는 용돈 지출도 들어 있다.
 */
export function TodayLedger() {
  const { data, today } = useData();
  const [who, setWho] = useState<Who | null>(null);
  // 닫히는 동안에도 마지막으로 연 쪽을 그대로 보여 준다 (null 이 되자마자 바뀌면 닫히는 시트 내용이 바뀐다)
  const [shown, setShown] = useState<Who>("a");
  const s = data.settings;
  const days = todayByPayer(data.spendings, today);
  const { box, held } = useLanding(today, days);
  const open = (w: Who) => {
    setShown(w);
    setWho(w);
  };
  const items = shown === "all" ? [...days.a.items, ...days.b.items].sort((x, y) => y.created_at.localeCompare(x.created_at)) : days[shown].items;
  return (
    <section className="group flat today" aria-labelledby="today-h">
      <div className="group-head">
        <h2 id="today-h">오늘 쓴 돈</h2>
        <button type="button" className="today-total" aria-haspopup="dialog" onClick={() => open("all")}>
          <span className="sr-only">두 사람 합계 </span>
          <Money value={(held.a ?? days.a).total + (held.b ?? days.b).total} />
          <Icon icon={ChevronRight} />
        </button>
      </div>
      <div ref={box} className="ledger">
        {PEOPLE.map((p) => {
          // 기록지가 들어오는 동안은 보내기 직전 값 (시트·합계 내역은 늘 실제 값)
          const day = held[p] ?? days[p];
          const latest = day.items[0];
          const cat = latest && data.categories.find((c) => c.id === latest.category_id)?.name;
          return (
            <button key={p} type="button" className="ledger-side" data-payer={p} aria-haspopup="dialog" onClick={() => open(p)}>
              <span className="ledger-who">
                <PersonMark owner={p} size={24} />
                <b>{nameOf(s, p)}</b>
                <Icon icon={ChevronRight} />
              </span>
              <span className="ledger-body">
                <LedgerFig payer={p} today={today} total={day.total} />
                <span className="ledger-foot">
                  {latest ? (
                    <span className="ledger-last">
                      <span className="ledger-glyph" style={{ color: spendingVisual(data, latest).ink }}>
                        <CatGlyph icon={spendingVisual(data, latest).icon} />
                      </span>
                      <span>{latest.memo || cat || bucketOf(s, latest.owner)}</span>
                    </span>
                  ) : (
                    <span className="ledger-last">기록 없음</span>
                  )}
                  <span className="ledger-count">{day.items.length}건</span>
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <Sheet open={who !== null} onOpenChange={(v) => !v && setWho(null)} title={shown === "all" ? "오늘 쓴 돈" : `${nameOf(s, shown)} · 오늘 쓴 돈`}>
        {items.length === 0 ? (
          <EmptyState title="오늘 기록이 아직 없어요" body="오늘 결제한 지출을 적으면 여기에 모여요." />
        ) : (
          <div className="rows">
            {items.map((r) => (
              <SpendRow key={r.id} r={r} />
            ))}
          </div>
        )}
      </Sheet>
    </section>
  );
}
