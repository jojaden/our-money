"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { House, Layers, ListChecks, ReceiptText, CalendarDays, CalendarPlus, Settings, Plus, ChevronLeft, ChevronRight } from "lucide-react";
import { Icon } from "./ds/Icon";
import { appCan, toApp, useInApp } from "@/lib/native";
import { useTheme } from "@/lib/theme";
import { useRouter } from "next/navigation";
import { StoreProvider, useStore } from "@/lib/store";
import { useMatch } from "@/lib/media";
import { signInWithGoogle, signOut } from "@/lib/repo";
import { addMonths, type MonthSpending } from "@/lib/calc";
import { monthLabel } from "@/lib/format";
import type { Spending } from "@/lib/types";
import { addDays, type Range } from "@/lib/calendar";
import { Mark } from "./ui";
import { afterSheet } from "./ds/Layer";
import { Toasts } from "./ds/Toast";
import { QuickAdd, type QuickDraft } from "./QuickAdd";
import { SpendingSheet } from "./SpendingSheet";
import { MonthSheet } from "./MonthSheet";
import { PaydayCheer } from "./PaydayCheer";
import { CelebrateWatch } from "./CelebrateWatch";
import { PartnerWatch } from "./PartnerWatch";
import { BellButton } from "./Bell";
import { NoticeSync } from "./NoticeSync";
import { CalendarSync } from "./CalendarSync";
import { ReminderSync } from "./ReminderSync";
import { PageTransition } from "./PageTransition";
import { monthTargets } from "@/lib/monthMotion";
import { useShownMonth } from "@/lib/shownMonth";
import { leaveWeek, showWeek, useWeekView } from "@/lib/calendarView";
import { Segmented } from "./ds/Segmented";
import { cssTimeMs, dragAxis, fromEdge } from "@/lib/motion";
import { weddingShown } from "@/lib/wedding";
import { showWedding, useWeddingView } from "@/lib/weddingView";
import { LoadingScreen, StageScreen } from "./Stage";

// 설정은 탭이 아니다 — 폰은 위쪽 막대의 내 동전 버튼, 데스크톱은 레일 맨 아래
const onTab = (path: string, href: string) => path === href || (href !== "/" && path.startsWith(`${href}/`));

const TABS = [
  { href: "/", label: "홈", icon: House },
  { href: "/plan", label: "플랜", icon: Layers },
  { href: "/check", label: "체크", icon: ListChecks },
  { href: "/ledger", label: "가계부", icon: ReceiptText },
  { href: "/calendar", label: "달력", icon: CalendarDays },
];

interface SheetCtx {
  /** pane: 넓은 화면에서 시트 대신 setPaneHost 로 받은 자리에 연다 */
  openSpending: (s?: Spending, opts?: { pane?: boolean }) => void;
  setPaneHost: (el: HTMLElement | null) => void;
  /** 달 고르기 — 큰 제목·위쪽 막대의 "11월". 모아 보기에서 열면 그 기간으로 "기간"이 열린다 */
  openMonths: (o?: { range?: Range }) => void;
}
const SheetContext = createContext<SheetCtx>({ openSpending: () => {}, openMonths: () => {}, setPaneHost: () => {} });
export const useSheets = () => useContext(SheetContext);

/** 화면마다 주된 버튼 하나 — 폰은 아래 원형 버튼, 데스크톱은 머리줄 버튼. 없는 화면(체크·설정)은 원형 버튼이 빠지고 캡슐이 넓어진다 */
export interface Primary {
  label: string;
  icon: "spending" | "event" | "add";
  /** 주된 일 — 바로 쓰기에 쓰던 것이 있으면 그것으로 시작한다 */
  run: (draft?: QuickDraft) => void;
  /** 바로 쓰기: 달력 첫 화면(폰)에서 버튼이 긴 막대가 되고, 펼쳐 쓰고 추가하면 시트 없이 바로 더한다(QuickAdd) */
  quick?: Quick;
}
export interface Quick {
  /** 접힌 막대 글자이자 입력칸 안내 — "11월 17일에 추가" */
  hint: string;
  add: (draft: QuickDraft) => void;
}
const PrimarySet = createContext<(p: Primary | null) => void>(() => {});
const PrimaryNow = createContext<Primary | null>(null);
export const usePrimary = () => useContext(PrimaryNow);
const ICON = { spending: Plus, event: CalendarPlus, add: Plus };
export function PrimaryIcon({ icon }: { icon: Primary["icon"] }) {
  return <Icon icon={ICON[icon]} />;
}

/** 그 화면의 주된 버튼을 정한다. 화면이 사라지면 같이 없어진다 (run·quick 은 늘 마지막 것을 부른다) */
export function usePrimaryAction(label: string, icon: Primary["icon"], run: (draft?: QuickDraft) => void, quick?: Quick) {
  const set = useContext(PrimarySet);
  const ref = useRef(run);
  const quickRef = useRef(quick);
  useEffect(() => {
    ref.current = run;
    quickRef.current = quick;
  });
  const hint = quick?.hint;
  useEffect(() => {
    set({ label, icon, run: (draft) => ref.current(draft), quick: hint ? { hint, add: (d) => quickRef.current?.add(d) } : undefined });
    return () => set(null);
  }, [set, label, icon, hint]);
}

function norm(p: string) {
  return p !== "/" && p.endsWith("/") ? p.slice(0, -1) : p;
}

function Nav() {
  const path = norm(usePathname() ?? "/");
  // 탭 아래 상세 화면(/ledger/all)도 그 탭에 있다
  const at = TABS.findIndex((t) => onTab(path, t.href));
  const primary = usePrimary();
  // 버튼이 빠질 때도 줄어드는 동안은 마지막 아이콘을 보여 준다
  const [last, setLast] = useState<Primary | null>(null);
  if (primary && primary !== last) setLast(primary);
  const shown = primary ?? last;
  // 바로 쓰기 — 펼침 여부와 쓰던 것. 추가는 바로 더하고, + ·자세히는 쓰던 것으로 시트를 연다
  const quick = primary?.quick;
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState<QuickDraft>({ title: "", time: "" });
  const clear = () => setDraft({ title: "", time: "" });
  const runPrimary = () => {
    const d = quick && draft.title.trim() ? draft : undefined;
    clear();
    primary?.run(d);
  };
  // 펼친 채 시트로 가면 펼침이 쌓은 뒤로 가기 기록이 빠진 뒤에 연다
  const more = () => {
    afterSheet(runPrimary);
    setComposing(false);
  };
  // 달력 첫 화면(폰)에서 숨은 캡슐을 다시 펼친다 — 모아 보기로 내렸을 때와 같은 모습(data-cal="peek").
  // 접기는 calendarStage 가 맡는다. 뒤로 가기 기록은 쌓지 않는다(화면을 막는 창이 아니라 메뉴의 한 상태)
  const tabs = useRef<HTMLElement>(null);
  const CurrentIcon = TABS[Math.max(0, at)].icon;
  const peek = () => {
    const root = document.documentElement;
    if (root.dataset.cal !== "focus") return;
    root.dataset.cal = "peek";
    tabs.current?.querySelector<HTMLElement>('a[aria-current="page"]')?.focus({ preventScroll: true });
  };
  return (
    <>
      <nav className="rail" aria-label="주요 메뉴">
        <Mark size={32} />
        {TABS.map(({ href, label, icon: Glyph }) => (
          <Link
            key={href}
            href={href}
            aria-current={onTab(path, href) ? "page" : undefined}
            aria-label={label}
            onClick={(e) => {
              if (path === href && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) && leaveWeek()) e.preventDefault();
            }}
          >
            <Icon icon={Glyph} />
            <span className="tip">{label}</span>
          </Link>
        ))}
        <span className="spacer" />
        <BellButton rail />
        <Link href="/settings" aria-current={path === "/settings" ? "page" : undefined} aria-label="설정">
          <Icon icon={Settings} />
          <span className="tip">설정</span>
        </Link>
      </nav>
      {/* 폰: 떠 있는 다섯 칸 캡슐 + 따로 뜬 원형 버튼(그 화면의 주된 일). 버튼이 없는 화면은 버튼이 줄어들며 캡슐이 그 자리까지 넓어진다 */}
      <div className={`navbar ${primary ? "" : "solo"}`}>
        {/* 접힌 메뉴 — 달력만 보일 때(폰)만 보이고, 누르면 캡슐이 다시 올라온다 (shell.css) */}
        <button type="button" className="nav-peek" aria-label="메뉴 펼치기" aria-expanded={false} aria-controls="tabbar" onClick={peek}>
          <Icon icon={CurrentIcon} />
        </button>
        <nav ref={tabs} id="tabbar" className={`tabbar ${at < 0 ? "none" : ""}`} aria-label="주요 메뉴" style={{ ["--i" as string]: Math.max(0, at) }}>
          {/* 알약 안에 같은 다섯 칸을 진한 색으로 한 겹 더 두고 알약과 반대로 움직인다 — 진한 글자가 알약 가장자리를 따라 바뀐다 (transform 만) */}
          <span className="tab-pill" aria-hidden="true">
            <span className="tab-ink">
              {TABS.map(({ href, label, icon: Glyph }) => (
                <span key={href} className="tab">
                  <Icon icon={Glyph} />
                  {label}
                </span>
              ))}
            </span>
          </span>
          {TABS.map(({ href, label, icon: Glyph }) => (
            <Link
              key={href}
              href={href}
              className="tab"
              aria-current={onTab(path, href) ? "page" : undefined}
              onClick={(e) => {
                if (path === href) {
                  e.preventDefault();
                  window.scrollTo({ top: 0, behavior: "smooth" });
                  // 달력에서 메뉴만 펼친 채(peek) 달력 칸을 누르면 달력으로 돌아온다는 뜻 — 접는다
                  if (document.documentElement.dataset.cal === "peek") document.documentElement.dataset.cal = "focus";
                }
              }}
            >
              <Icon icon={Glyph} />
              {label}
            </Link>
          ))}
        </nav>
        {/* 원형 버튼. 바로 쓰기가 있는 화면(달력 첫 화면, 폰)에서는 가운데 짧은 막대가 되어 왼쪽은 "…에 추가"(누르면 펼침), 오른쪽은 + (shell.css) */}
        <div className={`fab ${quick ? "typing" : ""} ${quick && composing ? "composing" : ""}`} inert={!primary}>
          {quick && (
            <QuickAdd
              hint={quick.hint}
              draft={draft}
              onDraft={setDraft}
              open={composing}
              onOpenChange={setComposing}
              onAdd={(d) => {
                quick.add(d);
                clear();
                setComposing(false);
              }}
              onMore={more}
            />
          )}
          {/* 바로 쓰기를 펼친 동안은 투명해지므로 탭 순서에서도 뺀다 (접힌 글자 버튼과 같은 방식) */}
          <button type="button" className="fab-btn" aria-label={shown?.label} tabIndex={quick && composing ? -1 : undefined} onClick={runPrimary}>
            {shown && (
              <span className="fab-icon" key={shown.icon}>
                <PrimaryIcon icon={shown.icon} />
                {/* 긴 막대일 때는 + (shell.css 가 둘 중 하나만 보인다) */}
                {quick && <Icon icon={Plus} className="fab-plus" />}
              </span>
            )}
          </button>
        </div>
      </div>
    </>
  );
}

function Gate({ path, children }: { path: string; children: React.ReactNode }) {
  const { auth, data, loaded, error, reload } = useStore();
  // 처음 로그인에 달력 표만 먼저 왔으면 달력 화면만 그린다 (다른 화면은 나머지가 올 때까지 로딩)
  const ready = Boolean(data) && (loaded !== "calendar" || path === "/calendar");

  if (auth.state === "signed-out") {
    return (
      <StageScreen
        login
        title="반가워요!"
        body="한지붕에서 두 사람의 한 달 돈을 함께 챙겨요"
        action="구글 계정으로 로그인"
        onAction={() => void signInWithGoogle()}
        fine="등록된 두 사람의 구글 계정만 들어올 수 있어요"
      />
    );
  }
  if (auth.state === "not-member") {
    // 관리자용 안내(members 표 바꾸기)는 README 로 — 이 화면은 두 사람이 보는 곳
    return (
      <StageScreen
        title="등록되지 않은 계정이에요"
        body={
          <>
            <span className="mail">{auth.email}</span> 계정은 이 가계부에 연결되어 있지 않아요
          </>
        }
        action="다른 계정으로 로그인"
        primary={false}
        onAction={() => void signOut()}
        fine="멤버로 등록된 구글 계정으로 다시 로그인해 주세요"
      />
    );
  }
  if (error && !ready) {
    return (
      <StageScreen
        title={auth.state === "loading" ? "연결할 수 없어요" : "데이터를 불러오지 못했어요"}
        body={error}
        action="다시 시도"
        onAction={() => (auth.state === "loading" ? window.location.reload() : void reload())}
      />
    );
  }
  if (!ready) return <LoadingScreen />;
  return <>{children}</>;
}

/**
 * 월 교체는 store의 monthMotion이 내용만 넘기는 쪽으로 빼고 → 교체 → 반대쪽에서 밀어 넣는다 (머리·위쪽 막대는 제자리).
 * 좌우로 쓸면 손가락을 따라 움직이다가 충분히 끌거나 빠르게 튕기면 그 자리에서 이어 달이 넘어간다.
 */
function PageMotion({ path, children }: { path: string; children: React.ReactNode }) {
  const { month, setMonth } = useShownMonth();
  const { setCalDay } = useStore();
  const week = useWeekView();
  const box = useRef<HTMLDivElement>(null);

  const g = useRef<{ x: number; y: number; t: number; id: number; lock: "x" | "y" | null; dx: number } | null>(null);

  // 머리(기간 줄)는 두고 아래 내용만 — 달력은 요일 줄도 두고 날짜 칸만 (monthTargets)
  const slide = (transform: string, opacity: string, transition: string) => {
    for (const c of monthTargets(box.current)) Object.assign(c.style, { transform, opacity, transition });
  };

  // 주간 보기의 띠는 같은 요일로 한 주씩 — 띠 밖(하루 내역)은 data-no-swipe 로 뺀다
  const shift = (n: 1 | -1) => (week ? setCalDay((now) => addDays(now, 7 * n), n) : setMonth(addMonths(month, n)));

  const back = () => slide("translateX(0)", "1", "transform var(--dur-slow) var(--ease-sheet), opacity 300ms ease");
  const drop = () => {
    const s0 = g.current;
    g.current = null;
    if (s0?.lock === "x") back();
  };

  const onDown = (e: React.PointerEvent) => {
    // 달 머리가 있는 화면에서만 (모아 보기·설정은 아님)
    if (!e.isPrimary) return drop(); // 두 번째 손가락이 닿으면 끌기가 아니다
    if (e.pointerType === "mouse" || !box.current?.querySelector(".page-head[data-month-head]")) return;
    if (path.startsWith("/calendar") && fromEdge(e.clientX)) return;
    // 카드를 옮기는 동안은 달을 넘기지 않는다
    if (document.documentElement.hasAttribute("data-arranging")) return;
    // 상세 판이 열려 있으면 그 달을 보는 중이다
    if (document.querySelector(".detail-pane")) return;
    const t = e.target as HTMLElement;
    // 가로로 스크롤되는 줄, 차트, 입력, 시트 위에서는 넘기지 않는다
    if (t.closest(".chips.scroll, .daily-plot, input, textarea, select, .sheet, [data-no-swipe]")) return;
    g.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, lock: null, dx: 0 };
  };
  const onMove = (e: React.PointerEvent) => {
    const s0 = g.current;
    if (!s0 || s0.id !== e.pointerId) return;
    // 꾹 눌러 카드를 들었으면 그 손가락은 카드 옮기기 몫
    if (document.documentElement.hasAttribute("data-arranging") && !s0.lock) {
      g.current = null;
      return;
    }
    const dx = e.clientX - s0.x;
    const dy = e.clientY - s0.y;
    if (!s0.lock) {
      s0.lock = dragAxis(dx, dy);
      if (!s0.lock) return;
      if (s0.lock === "x") (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (s0.lock !== "x") return;
    s0.dx = dx;
    // 손가락을 따라가되 멀리 갈수록 무거워진다 (러버밴드)
    const w = box.current?.offsetWidth || 360;
    const r = (dx * w * 0.55) / (w + 0.55 * Math.abs(dx));
    slide(`translateX(${r}px)`, String(1 - Math.min(0.35, Math.abs(r) / w)), "none");
  };
  // 브라우저가 가져갔거나 전화·두 번째 손가락으로 끊긴 끌기는 놓은 것이 아니다 — 거리와 속도에 상관없이 제자리로
  const onCancel = (e: React.PointerEvent) => {
    if (g.current?.id === e.pointerId) drop();
  };
  const onUp = (e: React.PointerEvent) => {
    const s0 = g.current;
    g.current = null;
    if (!s0 || s0.id !== e.pointerId || s0.lock !== "x") return;
    const dt = Math.max(1, performance.now() - s0.t);
    const v = s0.dx / dt; // px/ms
    const commit = Math.abs(s0.dx) > 80 || Math.abs(v) > 0.45;
    if (commit) {
      // 끈 자리에서 그대로 빠져나가게 인라인 위치는 두고 넘긴다 (monthMotion 이 이어받고, 새 달은 새로 그린다)
      shift(s0.dx < 0 ? 1 : -1);
    } else {
      back();
    }
  };

  return (
    <div
      ref={box}
      // 달을 넘겨도 화면은 그대로 두고 값만 바꾼다(지난 달 값에서 이어 가기) — 달마다 비울 상태는 그 컴포넌트가 month 로 비운다
      key={path}
      className="page-enter"
      style={{ touchAction: "pan-y" }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onCancel}
    >
      {children}
    </div>
  );
}

/**
 * 위쪽 막대의 달 이름. 바뀌면 옛 이름은 넘긴 쪽으로 빠지고 새 이름이 반대쪽에서 굴러 들어온다
 * (다음 달은 아래에서 위로, 지난달은 위에서 아래로 — 숫자 카운터처럼). 두 이름은 같은 칸에 겹쳐 둔다.
 */
function BarMonth({ month, stacked }: { month: string; /** 다른 해의 연도를 달 위에 작게 — 옆에 보기 전환이 있는 달력 */ stacked?: boolean }) {
  const [view, setView] = useState({ month, prev: "", dir: 0 });
  if (view.month !== month) setView({ month, prev: view.month, dir: month > view.month ? 1 : -1 });
  // 이름 길이가 바뀌면("12월" ↔ "2027년 1월") 뒤따르는 "이번 달로"·알약이 한 번에 튀지 않게 칸 폭이 옛 폭에서 새 폭으로 이어서 변한다
  const name = (m: string) => {
    const [year, only] = monthLabel(m).split(" ");
    return stacked && only ? <><small>{year}</small>{only}</> : monthLabel(m);
  };
  const box = useRef<HTMLSpanElement>(null);
  const shown = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    // 아직 도는 폭 모션이 있으면 지금 보이는 폭에서 이어 간다 (달을 연달아 넘길 때)
    const running = el.getAnimations();
    const from = running.length ? el.offsetWidth : shown.current;
    running.forEach((a) => a.cancel());
    const to = el.offsetWidth;
    shown.current = to;
    if (from === null || from === to || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const css = getComputedStyle(document.documentElement);
    el.animate([{ width: `${from}px` }, { width: `${to}px` }], { duration: cssTimeMs(css.getPropertyValue("--dur-base"), 260), easing: css.getPropertyValue("--ease-decelerate").trim() || "ease-out" });
  }, [view.month]);
  return (
    <span ref={box} className={`bar-month-n num ${stacked ? "stacked" : ""}`} style={{ ["--dir" as string]: view.dir }}>
      {view.prev && (
        <span key={`out-${view.prev}`} className="out" aria-hidden="true" onAnimationEnd={() => setView((v) => ({ ...v, prev: "" }))}>
          {name(view.prev)}
        </span>
      )}
      <span key={view.month} className={view.prev ? "in" : undefined}>
        {name(view.month)}
      </span>
    </span>
  );
}

/**
 * 위쪽 막대 — 왼쪽 위 끝에 보고 있는 달("11월", 누르면 달 고르기)과 다른 달일 때 "이번 달로", 오른쪽에 종(알림 모음)과 톱니(설정). 화면 위에 붙어 있다.
 * 달은 좌우로 밀어 넘긴다(PageMotion). 화살표는 마우스처럼 정밀한 포인터에서만 달 양옆에 보인다(shell.css).
 * 달이 바뀌면 달 이름만 그 방향에서 굴러 들어오고(BarMonth) 막대는 제자리다.
 * 달이 없는 화면(설정·모아 보기)은 큰 제목이 막대 밑으로 지나가면 가운데에 그 제목이 작게 떠오른다.
 * 내용이 막대 밑으로 지나가면 막대가 유리 바탕이 된다. 데스크톱은 종·톱니가 레일 아래에 있어 막대에서는 뺀다.
 */
function TopBar({ path }: { path: string }) {
  const { auth, data, calDay, today } = useStore();
  const { month, now, setMonth, toNow } = useShownMonth();
  const { openMonths } = useSheets();
  const q = useSearchParams();
  const search = q.toString();
  // 모아 보기(달력 + 기간 주소)·설정은 달 대신 그 화면 제목
  const summary = path === "/calendar" && q.has("from");
  const settings = path === "/settings";
  const wedding = useWeddingView() && Boolean(data && weddingShown(data.settings)) && (path === "/plan" || path === "/check");
  const monthPage = !settings && !summary && !wedding && Boolean(month);
  const calendar = monthPage && path === "/calendar";
  const week = useWeekView();
  const away = calendar ? calDay !== today : month !== now;
  const bar = useRef<HTMLDivElement>(null);
  const [glass, setGlass] = useState(false);
  const [title, setTitle] = useState("");
  useEffect(() => {
    const head = document.querySelector<HTMLElement>(".page-head");
    const h1 = head?.querySelector<HTMLElement>("h1");
    // 달 화면은 머리 전체, 나머지는 보이는 큰 제목이 막대 밑으로 지나갈 때
    const row = head?.querySelector<HTMLElement>(".title-row") ?? head?.querySelector<HTMLElement>("h1:not(.sr-only)") ?? head;
    if (!row) return;
    const h = bar.current?.offsetHeight ?? 64;
    // 처음 한 번은 바로 불린다. 막대 아래 선을 지나 위로 올라갔을 때만 유리 (화면 아래로 벗어난 것은 아님)
    const io = new IntersectionObserver(
      ([e]) => {
        setTitle(h1?.textContent?.trim() ?? "");
        setGlass(!e.isIntersecting && e.boundingClientRect.top < h);
      },
      { rootMargin: `-${h}px 0px 0px 0px` },
    );
    io.observe(row);
    return () => io.disconnect();
  }, [path, month, search, wedding]);
  const demo = auth.state === "demo" && (
    <Link href="/settings" className="pill warning">
      예시<span className="demo-label"> 데이터</span>
    </Link>
  );
  return (
    <div ref={bar} className={`topbar ${glass ? "glass" : ""} ${calendar ? "cal-bar" : ""}`}>
      {monthPage ? (
        <div className="bar-month">
          <button type="button" className="bar-step" aria-label={`지난달 (${monthLabel(addMonths(month, -1))})`} onClick={() => setMonth(addMonths(month, -1))}>
            <Icon icon={ChevronLeft} />
          </button>
          <button type="button" className="bar-month-btn" aria-haspopup="dialog" aria-label={`${monthLabel(month)}, 다른 달 고르기`} onClick={() => openMonths()}>
            <BarMonth month={month} stacked={calendar} />
          </button>
          <button type="button" className="bar-step" aria-label={`다음 달 (${monthLabel(addMonths(month, 1))})`} onClick={() => setMonth(addMonths(month, 1))}>
            <Icon icon={ChevronRight} />
          </button>
          {away && (
            <button type="button" className="to-now" onClick={toNow}>
              {calendar ? "오늘" : "이번 달로"}
            </button>
          )}
          {!(calendar && away) && demo}
        </div>
      ) : wedding ? (
        <div className="bar-month">
          <span className="bar-title" aria-hidden="true">
            결혼 준비
          </span>
          {demo}
        </div>
      ) : (
        <>
          {/* 왼쪽은 오른쪽 두 버튼만큼 비워 작은 제목을 가운데에 둔다 (예시 데이터 알약만 여기에) */}
          <div className="bar-lead">{demo}</div>
          <span className="bar-mini" aria-hidden="true">
            {title}
          </span>
        </>
      )}
      {calendar && <Segmented label="달력 보기" value={week ? "week" : "month"} onChange={(v) => showWeek(v === "week")} options={[{ value: "month", label: "월간" }, { value: "week", label: "주간" }]} />}
      <div className="bar-actions">
        <BellButton />
        <Link href="/settings" className="sq gear" aria-label="설정" aria-current={settings ? "page" : undefined}>
          <Icon icon={Settings} />
        </Link>
      </div>
    </div>
  );
}

/** 앱이 열어 달라는 화면 (위젯 → 달력·체크·가계부, 폰 알림 → 달력·체크). 위젯의 지출 기록은 "record" 로 기록 창을 연다 */
const OPEN_PATHS: Record<string, string> = { calendar: "/calendar/", check: "/check/", ledger: "/ledger/" };

function Frame({ children }: { children: React.ReactNode }) {
  const [sheet, setSheet] = useState<{ open: boolean; session: number; editing?: Spending; pane?: boolean }>({ open: false, session: 0 });
  const [paneHost, setPaneHost] = useState<HTMLElement | null>(null);
  const wide = useMatch("(min-width: 1024px)");
  // 할부의 2회차 줄을 눌러도 원래 기록을 고친다
  const openSpending = useCallback((s?: Spending, opts?: { pane?: boolean }) => setSheet((previous) => ({ open: true, session: previous.session + 1, editing: (s as MonthSpending | undefined)?.inst?.orig ?? s, pane: opts?.pane })), []);
  // 열 때마다 보고 있는 달의 해에서 시작하도록 key 를 바꾼다
  const [months, setMonths] = useState<{ open: boolean; key: number; range?: Range }>({ open: false, key: 0 });
  const [primary, setPrimary] = useState<Primary | null>(null);
  const openMonths = useCallback((o?: { range?: Range }) => setMonths((x) => ({ open: true, key: x.key + 1, range: o?.range })), []);
  const path = norm(usePathname() ?? "/");
  const { data, loaded } = useStore();
  useEffect(() => {
    if (path !== "/plan" && path !== "/check") showWedding(false);
  }, [path]);
  // 달력 표만 먼저 온 동안은 화면 밖의 일(시트·축하·폰 위젯·알림 맞추기)을 미룬다 — 빈 표로 계산해 위젯·알림을 비우지 않게
  const all = Boolean(data) && loaded !== "calendar";
  const app = useInApp();
  const { dark, choice } = useTheme();
  const router = useRouter();

  // 상태 막대 색을 바탕에 맞춘다. 테마를 바꾸면 다시
  useEffect(() => {
    if (!data) return;
    const color = getComputedStyle(document.documentElement).getPropertyValue(path === "/" ? "--bg-base" : "--bg-grouped").trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
  }, [path, data, dark]);

  // 안드로이드 앱: 시스템 막대 아이콘과 웹뷰 바탕을 테마에 맞추게 알린다
  useEffect(() => {
    if (app) toApp({ type: "theme", dark, choice });
  }, [app, dark, choice]);

  // 안드로이드 앱: 위젯·폰 알림을 눌러 이미 열린 앱으로 오면 앱이 "ourmoney-open" 으로 화면을 알린다 (정해 둔 화면만)
  useEffect(() => {
    if (!app) return;
    const open = (e: Event) => {
      const key = String((e as CustomEvent).detail);
      // 이미 달력이면 이동하지 않는다. 같은 주소로 이동하면 Next 가 뒤로 가기 기록(주간·열린 시트)을 조용히 지운다
      if (key === "calendar" && norm(location.pathname) === "/calendar" && !new URLSearchParams(location.search).has("from")) return void leaveWeek();
      if (key === "record") return openSpending();
      if (!Object.hasOwn(OPEN_PATHS, key)) return;
      showWedding(false);
      router.push(OPEN_PATHS[key]);
    };
    window.addEventListener("ourmoney-open", open);
    return () => window.removeEventListener("ourmoney-open", open);
  }, [app, router, openSpending]);

  // 위젯의 지출 기록으로 처음 열면 앱이 /ledger/?record=1 을 연다 — 다시 읽어도 또 열리지 않게 주소에서 지운다
  useEffect(() => {
    if (!all || path !== "/ledger" || !new URLSearchParams(location.search).has("record")) return;
    const t = setTimeout(() => {
      window.history.replaceState(null, "", "/ledger/");
      openSpending();
    });
    return () => clearTimeout(t);
  }, [all, path, openSpending]);

  return (
    <SheetContext.Provider value={{ openSpending, openMonths, setPaneHost }}>
      <PrimarySet.Provider value={setPrimary}>
        <PrimaryNow.Provider value={primary}>
          <div className={data ? "shell" : undefined}>
            {data && <Nav />}
            <Gate path={path}>
              <main className={`canvas ${path === "/" ? "home" : ""}`}>
                {/* 위쪽 막대가 주소의 기간을 읽어서 Suspense 안에 둔다 (정적 내보내기) */}
                <Suspense fallback={null}>
                  <TopBar path={path} />
                </Suspense>
                <Suspense fallback={null}>
                  <PageTransition><PageMotion path={path}>{children}</PageMotion></PageTransition>
                </Suspense>
              </main>
              {all && <SpendingSheet open={sheet.open} session={sheet.session} editing={sheet.editing} host={sheet.pane && wide ? paneHost : null} onOpenChange={(open) => setSheet((s) => s.session === sheet.session ? { ...s, open } : s)} />}
              {/* 그달 체크를 모두 끝낸 순간 100% 축하 — 어느 화면에서 끝내든 */}
              {all && <CelebrateWatch />}
              {/* 상대가 공동 일정을 더하면 토스트 (켜져 있을 때) */}
              {all && <PartnerWatch />}
              {all && <MonthSheet key={months.key} open={months.open} range={months.range} onOpenChange={(open) => setMonths((x) => ({ ...x, open }))} />}
              {/* 내 월급날 그날 처음 열면 한 번: 동전 알갱이·진동·토스트 */}
              {all && <PaydayCheer />}
              {/* 안드로이드 앱: 결제 알림으로 맞춘 고정비·이체를 체크 — 서버 최신 내용으로만(저장본으로는 이미 적힌 지출을 못 보고 또 적을 수 있다) */}
              {loaded === "full" && app && <NoticeSync />}
              {/* 안드로이드 앱: 홈 화면 달력 위젯에 달력 요약 넘기기, 위젯을 누르면 달력으로 */}
              {all && app && appCan("widget") && <CalendarSync />}
              {/* 안드로이드 앱: 일정 미리 알림 · 월급날 · 나갈 돈 전날 폰 알림 */}
              {all && app && appCan("remind") && <ReminderSync />}
            </Gate>
          </div>
          <Toasts />
        </PrimaryNow.Provider>
      </PrimarySet.Provider>
    </SheetContext.Provider>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <StoreProvider>
      <Frame>{children}</Frame>
    </StoreProvider>
  );
}
