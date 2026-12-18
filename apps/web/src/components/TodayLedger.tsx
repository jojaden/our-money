"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useData } from "@/lib/store";
import type { Person } from "@/lib/types";
import { nameOf } from "@/lib/calc";
import { spendingVisual } from "@/lib/categories";
import { num } from "@/lib/format";
import { LANDED_EVENT, shouldLand, todayByPayer, type Landing } from "@/lib/today";
import { Money } from "./ui";
import { CatGlyph } from "./CatGlyphs";
import { Icon } from "./ds/Icon";
import { PersonMark } from "./ds/PersonMark";
import { Sheet } from "./ds/Sheet";
import { EmptyState } from "./ds/EmptyState";
import { useAnyLayerOpen } from "./ds/Layer";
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

/**
 * 방금 저장한 오늘 지출이 그 결제자 면으로 들어가는 기록지. 저장 성공 알림(LANDED_EVENT)이 오면 시트가 다 내려간 뒤 한 번만.
 * 데이터·금액은 기다리지 않는다(값은 저장과 함께 이미 바뀌기 시작한다). 겹쳐 오면(연속 입력) 새로 띄우지 않는다.
 */
function useLanding(today: string) {
  const box = useRef<HTMLDivElement>(null);
  const layerOpen = useAnyLayerOpen();
  const waiting = useRef<Landing | null>(null);
  const seen = useRef(new Set<string>());
  const busy = useRef(false);

  useEffect(() => {
    const fly = (l: Landing) => {
      const side = box.current?.querySelector<HTMLElement>(`[data-payer="${l.payer}"]`);
      if (!side || !inView(side)) return;
      busy.current = true;
      const paper = document.createElement("span");
      paper.className = "ledger-paper";
      paper.setAttribute("aria-hidden", "true");
      const what = document.createElement("span");
      what.textContent = l.memo;
      paper.append(what, `${num(l.amount)}원`);
      side.append(paper);
      const body = side.querySelector(".ledger-body");
      body?.animate([{ transform: "none" }, { transform: "translateY(5px)", offset: 0.6 }, { transform: "none" }], { duration: PRESS_MS, delay: PAPER_MS - PRESS_MS, easing: "ease-out" });
      const a = paper.animate(
        [
          { transform: "translateY(-161px) rotate(-10deg) scale(.82)", opacity: 0 },
          { transform: "translateY(-123px) rotate(-5deg)", opacity: 1, offset: 0.21, easing: "ease-out" },
          { transform: "translateY(-110px) rotate(-3deg)", offset: 0.54, easing: "cubic-bezier(.45,0,.25,1)" },
          { transform: "translateY(4px)", opacity: 1 },
        ],
        { duration: PAPER_MS, easing: "linear" },
      );
      const done = () => {
        paper.remove();
        busy.current = false;
      };
      a.finished.then(done, done);
    };
    // 시트가 완전히 내려가(.sheet 가 없어지면) 띄운다 — 1.2초 넘게 걸리면 그만둔다
    const start = () => {
      const l = waiting.current;
      if (!l) return;
      const t0 = performance.now();
      const wait = () => {
        if (waiting.current !== l) return;
        if (document.querySelector(".sheet")) {
          if (performance.now() - t0 < 1200) requestAnimationFrame(wait);
          else waiting.current = null;
          return;
        }
        waiting.current = null;
        fly(l);
      };
      requestAnimationFrame(wait);
    };
    const on = (e: Event) => {
      const l = (e as CustomEvent<Landing>).detail;
      if (!shouldLand(l, today, seen.current, busy.current || waiting.current !== null, still())) return;
      seen.current.add(l.id);
      waiting.current = l;
      if (!layerOpen) start();
    };
    if (!layerOpen) start();
    window.addEventListener(LANDED_EVENT, on);
    return () => window.removeEventListener(LANDED_EVENT, on);
  }, [today, layerOpen]);
  return box;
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
  const box = useLanding(today);
  const s = data.settings;
  const days = todayByPayer(data.spendings, today);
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
          <Money value={days.a.total + days.b.total} />
          <Icon icon={ChevronRight} />
        </button>
      </div>
      <div ref={box} className="ledger">
        {PEOPLE.map((p) => {
          const day = days[p];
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
                <Money className="ledger-fig" value={day.total} />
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
