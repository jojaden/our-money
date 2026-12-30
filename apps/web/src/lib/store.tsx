"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ArrangePage, CardOrder, Check, Data, HistoryRow, Month, MonthItem, Person, Row, Spending, TableName } from "./types";
import { readOutbox, saveOutbox } from "./outbox";
import { getRepo, hasSupabase, currentMember, supabase, LIST_TABLES, SNAPSHOT_KEY, WEDDING_TABLES, withoutWedding, ConflictError, RetryableError, upsertOp, deleteOp, type Change, type Op } from "./repo";
import { addMonths, currentMonth, householdSpendings, latestMonthBefore, monthRow, nameOf, paydayDate, paydayNextOf, periodOf, startItems, snapshotItems, withUserNames } from "./calc";
import { createMonthMotion } from "./monthMotion";
import { claimApp, haptic, hideFromApp } from "./native";
import { markArrival } from "./fresh";
import { isDay } from "./calendar";
import { num, ymd } from "./format";
import { weddingReady } from "./wedding";

type Auth =
  | { state: "loading" }
  | { state: "demo" }
  | { state: "signed-out" }
  | { state: "not-member"; email: string }
  /** saved: 이 기기 저장본으로 먼저 연 것 — 서버에서 계정을 확인하기 전 (그동안 저장은 보내지 않고 모아 둔다) */
  | { state: "member"; email: string; saved?: boolean };

/**
 * 데이터가 어디까지 왔는지.
 * calendar = 처음 로그인(저장본 없음)에 달력 표(CALENDAR_TABLES)만 먼저 온 것 — 달력 화면만 그린다.
 * saved = 이 기기에 저장해 둔 지난 내용 — 모든 화면을 그리되, 저절로 쓰는 일(새 달 만들기·결제 알림 기록)은 하지 않는다.
 * full = 서버에서 전부 받은 것.
 */
export type Loaded = "calendar" | "saved" | "full";
export type SaveResult = "saved" | "queued" | "rejected" | "conflict";

export interface Toast {
  id: number;
  text: string;
  undo?: () => void;
  /** 실패 알림: 저절로 사라지지 않고 닫을 때까지 남는다 */
  error?: boolean;
  /** 글 한 줄 대신 그리는 영수증 모양 본문 (저장 직후 — components/Receipt). text 는 화면 읽기용으로 남는다 */
  body?: ReactNode;
  /** 같은 key 의 토스트가 있으면 그것을 대신한다 (영수증이 쌓이지 않게) */
  key?: string;
  /** 대기 중인 저장을 전송했을 때 표시할 완료 문구 */
  queued?: string;
}

/** 일반 알림은 최근 두 건만 남기고, 오류는 닫을 때까지 보관한다. */
export function appendToast(toasts: Toast[], next: Toast): Toast[] {
  const remaining = toasts.filter((item) => !next.key || item.key !== next.key);
  const errors = remaining.filter((item) => item.error);
  const status = remaining.filter((item) => !item.error);
  return next.error ? [...errors, next, ...status] : [...errors, ...status.slice(-1), next];
}

/** 대기 안내를 완료로 바꾼다. 같은 알림의 초점과 되돌리기 동작을 유지한다. */
export function finishQueuedToasts(toasts: Toast[], count: number, id: number): Toast[] {
  const remaining = toasts.filter((item) => item.key !== "outbox-recovered");
  if (remaining.some((item) => item.queued)) {
    return remaining.map((item) => item.queued ? {
      ...item,
      text: item.queued,
      queued: undefined,
    } : item);
  }
  return appendToast(remaining, { id, text: `보내기를 기다리던 저장 ${count}건을 보냈어요`, key: "outbox-recovered" });
}

interface Store {
  auth: Auth;
  /** 결혼 준비로 옮긴 지출은 여기 없다 — moved 에 있고, latest() 는 모두 준다 */
  data: Data | null;
  /** 결혼 준비로 옮긴 지출 (id → 지출). 불러온 기간의 것만 */
  moved: ReadonlyMap<string, Spending>;
  loaded: Loaded | null;
  error: string | null;
  me: Person;
  setMe: (p: Person) => void;
  month: string;
  setMonth: (m: string) => void;
  setLinkedMonth: (m: string, href: string) => void;
  /** 달력에서 고른 날 — 월간·주간이 함께 쓴다. 가계부 월(month)과 따로라 달력에서 달을 넘겨도 다른 화면의 월은 그대로다 */
  calDay: string;
  /** 함수를 주면 마지막으로 고른 날에서 센다 — 넘어가는 중에 또 눌러도 한 주씩 쌓이게. dir: 내용이 넘어가는 쪽. 비우면 달이 바뀔 때만 앞뒤로 넘긴다 */
  setCalDay: (day: string | ((now: string) => string), dir?: -1 | 0 | 1) => void;
  /** 이 날짜부터의 지출은 모두 받았다. 아직 하나도 안 받았으면 null — 그 앞은 0원이 아니라 모르는 것 */
  spendingsSince: string | null;
  today: string;
  reload: (table?: TableName) => Promise<void>;
  exportSpendings: () => Promise<Spending[]>;
  /** 바뀐 기록 한 쪽 (최근 것부터, before 보다 앞선 것) */
  loadHistory: (before: number | null) => Promise<HistoryRow[]>;
  /** start(YYYY-MM-DD) 부터의 지출이 없으면 그 앞 기간만 더 불러온다 (달력 기간 모아 보기) */
  loadSpendingsFrom: (start: string) => Promise<boolean>;
  /**
   * 저장들. 화면에는 바로 반영하고 서버로 보낸다. 거절하지 않고 결과만 돌려준다:
   * true = 저장됨(또는 연결 문제로 폰에 보관, 나중에 보냄), false = 충돌·잘못된 값으로 못 함(알림과 다시 읽기는 이미 했음)
   */
  upsert: <T extends TableName>(table: T, rows: Row<T>[], opts?: { ignoreDuplicates?: boolean }) => Promise<boolean>;
  remove: (table: TableName, ids: string[]) => Promise<boolean>;
  /** 여러 저장을 한 번에 — 전부 되거나 전부 안 된다 (upsertOp / deleteOp 로 만든다) */
  batch: (ops: Op[]) => Promise<boolean>;
  /**
   * 대기 상태를 별도로 안내하는 작업의 저장 결과.
   * quiet: 거절·충돌을 부르는 쪽이 화면 안에서 직접 알린다 — 전역 오류 알림을 띄우지 않는다(다시 읽기는 그대로). 폰에 보관된 뒤의 거절은 다시 알린다
   */
  batchResult: (ops: Op[], opts?: { quiet?: boolean }) => Promise<SaveResult>;
  /** 보내지 못하고 폰에 보관 중인 저장 수 (연결되면 자동으로 보낸다). 보내는 중인 것은 세지 않는다 */
  pending: number;
  /** 부르는 순간의 데이터(결혼 준비로 옮긴 지출까지) — 알림의 되돌리기처럼 그린 뒤 한참 지나 부르는 곳이 지금 줄을 읽는다 */
  latest: () => Data | null;
  /** 아직 서버가 받았다고 하지 않은 저장 수 (보내는 중 + 보관 중) — 로그아웃 전에 묻는 데 쓴다 */
  unsent: () => number;
  startMonth: (month: string, opts?: { from?: string | null; oneOffs?: boolean }) => Promise<boolean>;
  startMonthResult: (month: string, opts?: { from?: string | null; oneOffs?: boolean }) => Promise<SaveResult>;
  /** 저장했거나 기기에 보관했으면 true */
  toggleCheck: (c: Omit<Check, "done_at" | "done_by">, done: boolean) => Promise<boolean>;
  togglePaid: (item: MonthItem) => Promise<boolean>;
  /** 이 기기에서 직접 완료로 체크한 횟수 — 100% 축하는 이게 늘었을 때만 다시 띄운다 (실시간 동기화의 되풀이로는 늘지 않는다) */
  doneSeq: number;
  /** 로그인한 사람(me)의 이름 바꾸기 — 다른 사람 이름은 그 사람만 바꾼다 */
  setMyName: (name: string) => Promise<void>;
  /** 로그인한 사람(me)의 화면별 카드 순서 (서버 줄, 015 전이면 이 기기) */
  cardOrder: CardOrder;
  /** 한 화면의 카드 순서를 바꾼다. null 이면 처음 순서로 */
  setCardOrder: (page: ArrangePage, keys: string[] | null) => Promise<void>;
  toasts: Toast[];
  toast: (text: string, undo?: () => void, opts?: { error?: boolean; body?: ReactNode; key?: string; queued?: string }) => void;
  dismissToast: (id: number) => void;
}

/**
 * 아직 없는 달의 줄 — 월급은 설정의 월급('이번 달만' 바꾼 월급은 이어지지 않는다). 설정에 없으면 가져올 달(없으면 지난달)에서.
 * 이 줄이 생기면 그 달이 시작된 것으로 본다 (빈 플랜에 항목·월급을 처음 저장할 때 같이 만든다).
 */
export function blankMonth(data: Data, m: string, from?: string | null): Month {
  const src = from ? monthRow(data, from) : monthRow(data, addMonths(m, -1));
  return {
    id: m,
    income_a: data.settings.salary_a || (src?.income_a ?? 0),
    income_b: data.settings.salary_b || (src?.income_b ?? 0),
    extra_income: 0,
    extra_note: "",
    created_at: new Date().toISOString(),
  };
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("StoreProvider 가 없습니다");
  return s;
}

/** 데이터가 준비된 화면에서만 쓴다 */
export function useData(): Store & { data: Data } {
  const s = useStore();
  if (!s.data) throw new Error("데이터가 아직 없습니다");
  return s as Store & { data: Data };
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const ME_KEY = "our-money-me";
const MONTH_KEY = "our-money-month";
const CAL_DAY_KEY = "our-money-cal-day";

/** 처음 보여 줄 달: 이 탭에서 보던 달, 없으면 오늘이 든 가계부 달 */
function openingMonth(d: Data, today: string): string {
  let saved: string | null = null;
  try {
    saved = sessionStorage.getItem(MONTH_KEY);
  } catch {}
  return saved ?? currentMonth(d.settings.cycle_start, today);
}

/** 이 기기 저장본: 마지막으로 서버에서 전부 받은 내용(+ 보내기 전 저장). 계정이 같을 때만 쓴다 */
interface Snapshot {
  email: string;
  person: Person;
  data: Data;
}
function readSnapshot(): Snapshot | null {
  try {
    const v = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) ?? "null") as Partial<Snapshot> | null;
    // 결혼 준비 표(031)가 생기기 전 저장본은 빈 목록으로 채워 연다 — 웹을 올린 날에도 연결 없이 열리게
    // 옛 웹은 표 없이 설정 칸만 남기므로, 그 칸도 떼어 아직 받지 않은 것을 '없음'으로 보이지 않게 한다
    if (v?.data?.settings && WEDDING_TABLES.some((t) => !v.data![t])) v.data.settings = withoutWedding(v.data.settings);
    if (v?.data) for (const t of WEDDING_TABLES) v.data[t] ??= [];
    // 그 밖의 표가 새로 생기기 전에 남긴 저장본은 버린다 (없는 표를 읽다 멈추지 않게)
    return v && typeof v.email === "string" && (v.person === "a" || v.person === "b") && v.data?.settings && LIST_TABLES.every((t) => Array.isArray(v.data?.[t]))
      ? (v as Snapshot)
      : null;
  } catch {
    return null;
  }
}
function writeSnapshot(v: Snapshot | null) {
  try {
    if (v) localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(v));
    else localStorage.removeItem(SNAPSHOT_KEY);
  } catch {
    // 저장소가 가득 찼거나 막혔으면 다음 열 때 서버에서 받는다
    try {
      localStorage.removeItem(SNAPSHOT_KEY);
    } catch {}
  }
}

/** 결혼 준비 칸은 표까지 모두 읽은 전체 불러오기만 켠다. 실시간·저장 결과로 온 설정 줄이 먼저 켜지 않게 뗀다 */
const keepGate = (now: Data["settings"], next: Data["settings"]) => (weddingReady(now) ? next : withoutWedding(next));

function applyLocal<T extends TableName>(d: Data, table: T, rows: Row<T>[], ignoreDuplicates?: boolean): Data {
  if (table === "settings") return { ...d, settings: keepGate(d.settings, { ...d.settings, ...(rows[0] as Data["settings"]) }) };
  const key = table as (typeof LIST_TABLES)[number];
  const list = [...(d[key] as unknown as { id: string }[])];
  for (const row of rows as unknown as { id: string }[]) {
    const i = list.findIndex((x) => x.id === row.id);
    if (i >= 0) {
      if (!ignoreDuplicates) list[i] = { ...list[i], ...row };
    } else list.push(row);
  }
  return { ...d, [key]: list };
}

/** 저장을 화면에 먼저 반영한다 (서버 응답 전, 그리고 서버에서 다시 읽은 뒤 아직 못 보낸 저장을 다시 얹을 때) */
function applyOpsLocal(d: Data, ops: Op[], only?: TableName): Data {
  for (const o of ops) {
    if (only && o.table !== only) continue;
    if (o.op === "upsert") d = applyLocal(d, o.table, o.rows as never, o.ignore_duplicates);
    else if (o.table !== "settings") {
      const key = o.table as (typeof LIST_TABLES)[number];
      d = { ...d, [key]: (d[key] as unknown as { id: string }[]).filter((x) => !o.ids.includes(x.id)) };
    }
  }
  return d;
}

/** 다른 줄에서 복사해 새로 만드는 줄: rev·만든 시각 같은 기록 칸은 서버가 새로 채우게 뺀다 */
export function fresh<T extends object>(row: T): T {
  const out = { ...row } as Record<string, unknown>;
  for (const k of ["rev", "created_at", "created_by", "updated_at", "updated_by"]) delete out[k];
  return out as T;
}

/** 보내지 못한 저장 (폰에 보관, 연결되면 순서대로 다시 보낸다) */
interface Pending {
  seq: number;
  ops: Op[];
  /** 이 저장을 만든 계정 — 다른 계정으로 로그인이 바뀌면 보내지 않는다 */
  email?: string | null;
}
const MAX_TRIES = 3;
/** 다시 보내기 전 기다림: 0.5·1·2초 … 에 무작위(지터)를 섞어 두 폰이 같은 순간에 몰리지 않게 */
const backoff = (attempt: number) => Math.min(8000, 500 * 2 ** attempt) * (0.5 + Math.random() * 0.5);
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

type Revved = { id: string | number; rev?: number };

/**
 * 서버가 보낸 줄을 붙인다 (저장 결과, 실시간 변경). 이미 더 새 rev 를 갖고 있으면 늦게 온 옛 줄은 버린다.
 */
function mergeServer(d: Data, table: TableName, rows: Revved[]): Data {
  if (table === "settings") {
    const row = rows[0] as unknown as Data["settings"] | undefined;
    if (!row || (d.settings.rev ?? 0) > (row.rev ?? 0)) return d;
    return { ...d, settings: keepGate(d.settings, { ...d.settings, ...row }) };
  }
  const key = table as (typeof LIST_TABLES)[number];
  const list = [...(d[key] as unknown as Revved[])];
  for (const row of rows) {
    const i = list.findIndex((x) => x.id === row.id);
    if (i < 0) list.push(row);
    else if ((list[i].rev ?? 0) <= (row.rev ?? 0)) list[i] = { ...list[i], ...row };
  }
  return { ...d, [key]: list };
}

function applyChange(d: Data, c: Exclude<Change, { type: "RELOAD" }>): Data {
  if (c.type === "DELETE") {
    if (c.table === "settings") return d;
    const key = c.table as (typeof LIST_TABLES)[number];
    return { ...d, [key]: (d[key] as unknown as Revved[]).filter((x) => String(x.id) !== c.id) };
  }
  return mergeServer(d, c.table, [c.row as unknown as Revved]);
}

/**
 * 서버에 아직 못 보낸 카드 순서 — 015 전 DB(칸 없음)이거나 보내다 실패했을 때만 이 기기에 남긴다.
 * 남아 있으면 화면은 이것을 쓰고, 다음에 불러올 때 서버로 다시 보낸다. 보내지면 지운다. 누구의 순서인지도 남긴다(같은 기기 두 사람)
 */
const ORDER_KEY = "our-money-card-order";
interface LocalOrder {
  p: Person;
  o: CardOrder;
}
function readLocalOrder(): LocalOrder | null {
  try {
    const v = JSON.parse(localStorage.getItem(ORDER_KEY) ?? "null") as Partial<LocalOrder> | null;
    return v && (v.p === "a" || v.p === "b") && v.o && typeof v.o === "object" && !Array.isArray(v.o) ? { p: v.p, o: v.o } : null;
  } catch {
    return null;
  }
}
function writeLocalOrder(v: LocalOrder | null) {
  try {
    if (v) localStorage.setItem(ORDER_KEY, JSON.stringify(v));
    else localStorage.removeItem(ORDER_KEY);
  } catch {
    // 저장소가 막혀도 이번 실행 동안은 화면에 남는다
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [auth, setAuth] = useState<Auth>({ state: "loading" });
  const [data, setData] = useState<Data | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [me, setMeState] = useState<Person>("a");
  // 서버에 아직 없는 카드 순서 (보내는 중이거나 못 보낸 것). 있으면 서버 순서보다 앞선다
  const [localOrder, setLocalOrder] = useState<LocalOrder | null>(readLocalOrder);
  const [month, setMonthState] = useState<string>("");
  const [calPick, setCalPick] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [doneSeq, setDoneSeq] = useState(0);
  const [today, setToday] = useState(todayStr);
  const openAt = useCallback((d: Data) => {
    setMonthState((m) => m || openingMonth(d, todayStr()));
    setCalPick((c) => {
      if (c) return c;
      try {
        const saved = sessionStorage.getItem(CAL_DAY_KEY);
        return isDay(saved) ? saved : null;
      } catch {
        return null;
      }
    });
  }, []);
  const toastSeq = useRef(0);
  const todayNow = useRef(today);
  const repo = useMemo(() => (typeof window === "undefined" ? null : getRepo()), []);

  // 사라지는 시간은 토스트가 센다(Toasts) — 손가락·초점이 올라가 있는 동안 멈추고, 실패는 닫을 때까지 남는다
  const toast = useCallback((text: string, undo?: () => void, opts?: { error?: boolean; body?: ReactNode; key?: string; queued?: string }) => {
    const id = ++toastSeq.current;
    const key = opts?.key;
    setToasts((t) => appendToast(t, { id, text, undo, error: opts?.error, body: opts?.body, key, queued: opts?.queued }));
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  // 지출은 최근 약 13개월만 불러온다 (그 이전 달을 열면 그때 그 기간만 더 불러온다)
  const [spendingsSince, setSpendingsSince] = useState<string>(() => {
    const d = new Date(today);
    d.setDate(d.getDate() - 400);
    return ymd(d);
  });
  const spendingsFrom = useRef(spendingsSince);
  const spendingLoad = useRef<Promise<boolean>>(Promise.resolve(true));
  const lastFull = useRef(0);
  const outbox = useRef<Pending[]>([]);
  /** 서버가 받은 저장(받은 순서 번호와 서버 줄) — 그사이 나갔던 전체 불러오기가 늦게 와서 덮지 않게 다시 얹는다 */
  const landed = useRef<{ n: number; ops: Op[] }[]>([]);
  const landedN = useRef(0);
  /** 실시간으로 받은 변경(받은 순서 번호) — 그사이 나갔던 전체 불러오기가 늦게 와서 덮지 않게 다시 얹는다 */
  const arrived = useRef<{ n: number; c: Exclude<Change, { type: "RELOAD" }> }[]>([]);
  const arrivedN = useRef(0);
  /** 지금 로그인한 멤버 계정 (멤버가 아니거나 로그아웃이면 null) */
  const authEmail = useRef<string | null>(null);
  const [pending, setPending] = useState(0);

  const reload = useCallback(
    async (table?: TableName) => {
      if (!repo) return;
      try {
        if (table) {
          // 바뀐 테이블만 다시 불러온다
          const from = spendingsFrom.current;
          const rows = await repo.loadTable(table, { spendingsFrom: from });
          const pend = outbox.current.flatMap((p) => p.ops);
          setData((d) => {
            if (!d) return d;
            if (table === "spendings" && spendingsFrom.current < from) {
              const recent = rows as Data["spendings"];
              const have = new Set(recent.map((row) => row.id));
              const spendings = [...recent, ...d.spendings.filter((row) => row.date < from && !have.has(row.id))];
              return applyOpsLocal({ ...d, spendings }, pend, table);
            }
            return applyOpsLocal(table === "settings" ? { ...d, settings: keepGate(d.settings, rows as Data["settings"]) } : { ...d, [table]: rows }, pend, table);
          });
          return;
        }
        const from = spendingsFrom.current;
        const since = landedN.current;
        const heard = arrivedN.current;
        const d = await repo.load({
          spendingsFrom: from,
          // 아직 그린 것이 없으면(처음 로그인) 달력 표가 오는 대로 달력부터 그린다. 이미 있으면(저장본·지난 불러오기) 그대로 둔다
          first: (early) => {
            setData((cur) => cur ?? applyOpsLocal(early, outbox.current.flatMap((p) => p.ops)));
            setLoaded((l) => l ?? "calendar");
            openAt(early);
          },
        });
        lastFull.current = Date.now();
        // 받는 동안 서버가 받은 저장과 아직 보내지 못한 저장은 다시 얹는다 (늦게 온 옛 내용으로 덮어 입력이 사라지지 않게)
        const late = landed.current.filter((x) => x.n > since).flatMap((x) => x.ops);
        setData((cur) => {
          const next = applyOpsLocal(arrived.current.filter((x) => x.n > heard).reduce((acc, x) => applyChange(acc, x.c), d), [...late, ...outbox.current.flatMap((p) => p.ops)]);
          // 받는 동안 더 앞선 기간의 지출을 따로 받았으면(옛 달을 보던 중) 그 기간은 그대로 둔다
          if (!cur || spendingsFrom.current >= from) return next;
          const have = new Set(next.spendings.map((x) => x.id));
          return { ...next, spendings: [...next.spendings, ...cur.spendings.filter((x) => x.date < from && !have.has(x.id))] };
        });
        setLoaded("full");
        setError(null);
        openAt(d);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [repo, openAt],
  );

  const loadHistory = useCallback(async (before: number | null) => (repo ? repo.history(before) : []), [repo]);

  // 이 기기 저장본이 있으면 서버를 기다리지 않고 바로 그린다 (그리기 전에 — 로딩 화면이 스치지 않게).
  // 계정 확인과 최신 내용 받기는 그 뒤에 함께 시작하고, 다른 계정이거나 로그아웃이면 지운다
  const savedEmail = useRef<string | null>(null);
  /** 화면에 그린 데이터가 있는지 (있으면 계정 확인 때 달력 데이터를 또 받지 않는다) */
  const drawn = useRef(false);
  useEffect(() => {
    drawn.current = data !== null;
  }, [data]);
  const dataNow = useRef(data);
  useLayoutEffect(() => {
    dataNow.current = data;
  }, [data]);
  const latest = useCallback(() => dataNow.current, []);
  const exportSpendings = useCallback(async () => {
    if (!repo) return [];
    const spendings = await repo.exportSpendings();
    return householdSpendings({ spendings, wedding_payments: latest()?.wedding_payments ?? [] });
  }, [repo, latest]);
  useLayoutEffect(() => {
    if (!repo || !hasSupabase) return;
    const snap = readSnapshot();
    if (!snap) return;
    savedEmail.current = snap.email;
    authEmail.current = snap.email;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 미리 그린 HTML 과 맞추려고 첫 그리기 직후(칠하기 전)에 기기 저장본을 한 번 읽는다
    setMeState(snap.person);
    setData(snap.data);
    setLoaded("saved");
    openAt(snap.data);
    setAuth({ state: "member", email: snap.email, saved: true });
  }, [repo, openAt]);

  // 로그인 상태
  useEffect(() => {
    if (!repo) return;
    if (!hasSupabase) {
      setAuth({ state: "demo" });
      try {
        const saved = localStorage.getItem(ME_KEY);
        if (saved === "a" || saved === "b") setMeState(saved);
      } catch {}
      return;
    }
    let alive = true;
    let retry: number | undefined;
    // 확인은 한 번에 하나씩. 도는 동안 또 불리면(로그인·로그아웃) 끝난 뒤 한 번 더 — 같은 요청을 겹쳐 보내지 않게
    let running = false;
    let again = false;
    const check = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        do {
          again = false;
          await checkOnce();
        } while (again && alive);
      } finally {
        running = false;
      }
    };
    const checkOnce = async () => {
      let res: Awaited<ReturnType<typeof currentMember>>;
      try {
        // 아직 그린 것이 없으면 달력 첫 화면 데이터도 계정 확인과 함께 받는다 (021)
        res = await currentMember(savedEmail.current === null && !drawn.current);
      } catch (e) {
        // 연결이 안 돼 확인하지 못함: 로그인 상태는 그대로 두고, 5초 뒤·연결이 돌아오면 다시 확인한다
        if (!alive) return;
        setError(`연결할 수 없어요. 인터넷 연결을 확인해 주세요 (${e instanceof Error ? e.message : e})`);
        window.clearTimeout(retry);
        retry = window.setTimeout(() => void check(), 5000);
        return;
      }
      if (!alive) return;
      setError(null);
      // 로그아웃·멤버 아님·다른 계정이면 저장본과 그린 내용을 지운다
      if (!res || !res.member || (savedEmail.current !== null && savedEmail.current !== res.email)) {
        writeSnapshot(null);
        setData(null);
        setLoaded(null);
      }
      savedEmail.current = null;
      if (!res || !res.member) {
        authEmail.current = null;
        hideFromApp();
      } else claimApp(res.member.person);
      if (!res) setAuth({ state: "signed-out" });
      else if (!res.member) setAuth({ state: "not-member", email: res.email });
      else {
        const early = res.early;
        if (early) {
          setData((cur) => cur ?? applyOpsLocal(early, outbox.current.flatMap((p) => p.ops)));
          setLoaded((l) => l ?? "calendar");
          openAt(early);
        }
        setMeState(res.member.person);
        setAuth({ state: "member", email: res.email });
      }
    };
    // 처음 확인은 구독하자마자 오는 INITIAL_SESSION 으로. 한 시간마다의 토큰 갱신은 계정이 바뀐 것이 아니라 다시 확인하지 않는다
    const sub = supabase()?.auth.onAuthStateChange((event) => {
      if (event !== "TOKEN_REFRESHED") void check();
    });
    const online = () => void check();
    window.addEventListener("online", online);
    return () => {
      alive = false;
      window.clearTimeout(retry);
      sub?.data.subscription.unsubscribe();
      window.removeEventListener("online", online);
    };
  }, [repo, openAt]);

  const onChange = useRef<(c: Change) => void>(() => {});
  // 데이터 로드와 실시간 동기화: 처음엔 전체, 그다음엔 바뀐 테이블만. 저장본으로 열었으면 계정 확인과 함께 바로 시작한다
  const live = auth.state === "member" ? auth.email : auth.state === "demo" ? "demo" : null;
  useEffect(() => {
    if (!repo || !live) return;
    void reload();
    let timer: number | undefined;
    let whole = false;
    let waiting: TableName | undefined;
    onChange.current = (c) => {
      // 바뀐 줄을 바로 붙인다. 무엇이 바뀌었는지 모를 때만 다시 읽는다
      if (c.type !== "RELOAD") {
        arrived.current = [...arrived.current.slice(-199), { n: ++arrivedN.current, c }];
        setData((d) => {
          if (!d) return d;
          // 다시 읽기(앱 복귀·재연결)로 온 줄과 가려진 동안 온 줄은 표시하지 않는다
          if (c.type === "INSERT" && c.table === "spendings" && document.visibilityState === "visible" && !d.spendings.some((x) => x.id === c.row.id)) markArrival(String(c.row.id));
          return applyChange(d, c);
        });
        // 앱을 켜 둔 사이 031 이 실행됐다 — 표까지 다시 읽어야 켜진다
        const now = dataNow.current;
        if (c.type !== "DELETE" && c.table === "settings" && now && !weddingReady(now.settings) && weddingReady(c.row as unknown as Data["settings"])) void reload();
        return;
      }
      window.clearTimeout(timer);
      // 다시 붙을 때는 채널마다 따로 온다 — 전체를 읽으라는 것이 하나라도 있으면 뒤에 온 표 하나짜리가 지우지 못하게
      whole ||= !c.table || (waiting !== undefined && waiting !== c.table);
      waiting = c.table;
      timer = window.setTimeout(() => {
        const table = whole ? undefined : waiting;
        whole = false;
        waiting = undefined;
        void reload(table);
      }, 200);
    };
    const unsub = repo.subscribe((c) => onChange.current(c));
    // 앱으로·연결이 돌아왔을 때: 실시간 연결이 끊겼을 수 있으니 30초 이상 지났으면(처음 받기가 실패했으면) 전체를 다시
    const onFocus = () => {
      if (Date.now() - lastFull.current > 30_000) void reload();
    };
    // 앱을 켜 둔 채 날이 바뀌면 오늘을 옮긴다 (지출이 어제로 적히지 않게)
    const onDay = () => {
      const now = todayStr();
      if (now === todayNow.current) return;
      const before = todayNow.current;
      todayNow.current = now;
      setToday(now);
      void reload();
      // 이번 달을 보고 있었으면 새 달로. 시트가 열려 있으면 적던 달이 바뀌지 않게 둔다
      const start = dataNow.current?.settings.cycle_start;
      if (start === undefined || window.history.state?.sheet) return;
      setMonthState((m) => (m === currentMonth(start, before) ? currentMonth(start, now) : m));
    };
    const dayTimer = window.setInterval(onDay, 30_000);
    window.addEventListener("focus", onDay);
    window.addEventListener("ourmoney-resume", onDay);
    document.addEventListener("visibilitychange", onDay);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    return () => {
      unsub();
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
      window.clearInterval(dayTimer);
      window.removeEventListener("focus", onDay);
      window.removeEventListener("ourmoney-resume", onDay);
      document.removeEventListener("visibilitychange", onDay);
      window.clearTimeout(timer);
    };
  }, [repo, live, reload]);

  // 결혼 준비 표는 있는 것을 확인한 뒤에 구독한다 — 031 전 DB 에 없는 표를 구독하면 연결을 계속 다시 시도한다
  const weddingOn = data !== null && weddingReady(data.settings);
  useEffect(() => {
    if (!repo || !live || !weddingOn) return;
    return repo.subscribe((c) => onChange.current(c), true);
  }, [repo, live, weddingOn]);

  // 서버에서 전부 받은 뒤의 내용을 이 기기에 남긴다 (바뀔 때마다, 몰아서 1초 뒤에)
  const snapEmail = auth.state === "member" && !auth.saved && loaded === "full" ? auth.email : null;
  useEffect(() => {
    if (!hasSupabase || !snapEmail || !data) return;
    const t = window.setTimeout(() => writeSnapshot({ email: snapEmail, person: me, data }), 1000);
    return () => window.clearTimeout(t);
  }, [snapEmail, me, data]);

  // 불러온 범위보다 이전을 보면 그 기간 지출만 더 불러온다
  const loadSpendingsFrom = useCallback(
    (start: string) => {
      const load = spendingLoad.current.then(async () => {
        if (!repo) return false;
        if (start >= spendingsFrom.current) return true;
        const until = spendingsFrom.current;
        try {
          const older = await repo.loadSpendings(start, until);
          spendingsFrom.current = start;
          setSpendingsSince(start);
          setData((d) => {
            if (!d) return d;
            const have = new Set(d.spendings.map((x) => x.id));
            return { ...d, spendings: [...d.spendings, ...older.filter((x) => !have.has(x.id))] };
          });
          return true;
        } catch {
          return false;
        }
      });
      spendingLoad.current = load;
      return load;
    },
    [repo],
  );

  useEffect(() => {
    if (!data || !month) return;
    loadSpendingsFrom(periodOf(addMonths(month, -1), data.settings.cycle_start).start); // 지난달 비교·카드값까지
  }, [data, month, loadSpendingsFrom]);

  const monthMotion = useMemo(() => createMonthMotion(), []);
  useEffect(() => () => monthMotion.cancel(), [monthMotion]);
  // 넘기는 방향(앞 달·뒤 달)을 정하려고 지금 보고 있는 달을 둔다
  const monthNow = useRef(month);
  const openMonth = useRef("");
  useEffect(() => {
    monthNow.current = month;
    if (data) openMonth.current = currentMonth(data.settings.cycle_start, today);
  }, [month, data, today]);
  const calDay = calPick ?? today;
  // 마지막으로 고른 날. 넘기는 움직임이 끝나야 화면(calDay)이 따라온다
  const calNow = useRef(calDay);
  useEffect(() => {
    calNow.current = calDay;
  }, [calDay]);
  const setMonth = useCallback((m: string) => {
    const now = monthNow.current;
    void monthMotion.run(() => setMonthState(m), m > now ? 1 : m < now ? -1 : 0);
    // 다른 화면에서 고른 달로 달력도 열린다. 반대로 달력에서 넘긴 달은 가계부 월을 바꾸지 않는다
    const day = m === openMonth.current ? null : `${m}-01`;
    calNow.current = day ?? today;
    setCalPick(day);
    try {
      sessionStorage.setItem(MONTH_KEY, m);
      if (day) sessionStorage.setItem(CAL_DAY_KEY, day);
      else sessionStorage.removeItem(CAL_DAY_KEY);
    } catch {}
  }, [monthMotion, today]);

  const setCalDay = useCallback((next: string | ((now: string) => string), dir?: -1 | 0 | 1) => {
    const day = typeof next === "function" ? next(calNow.current) : next;
    const [to, from] = [day.slice(0, 7), calNow.current.slice(0, 7)];
    const way = dir ?? (to > from ? 1 : to < from ? -1 : 0);
    calNow.current = day;
    // 오늘은 날짜로 남기지 않는다 — 날이 바뀐 뒤 다시 열면 그날이 오늘이다
    const pick = day === today ? null : day;
    if (way) void monthMotion.run(() => setCalPick(pick), way);
    else {
      monthMotion.cancel();
      setCalPick(pick);
    }
    try {
      if (pick) sessionStorage.setItem(CAL_DAY_KEY, pick);
      else sessionStorage.removeItem(CAL_DAY_KEY);
    } catch {}
  }, [monthMotion, today]);

  // 알림·선이체로 다른 기간을 열 때만 출발한 달을 기록한다. 같은 페이지의 시트 닫기는 제외한다.
  const applyLinkedMonth = useCallback((target: string) => {
    monthMotion.cancel();
    // 넘어가던 달력의 날은 버리지 않는다
    setCalPick(calNow.current === today ? null : calNow.current);
    setMonthState(target);
    try {
      sessionStorage.setItem(MONTH_KEY, target);
    } catch {}
  }, [monthMotion, today]);
  const setLinkedMonth = (target: string, href: string) => {
    if (target === month) return;
    const destination = new URL(href, location.href);
    if (destination.pathname !== location.pathname || destination.search !== location.search) {
      history.replaceState({ ...history.state, returnMonth: month }, "");
    }
    applyLinkedMonth(target);
  };
  useEffect(() => {
    const restore = (event: PopStateEvent) => {
      const state = { ...event.state };
      if (!state.returnMonth || state.sheet) return;
      applyLinkedMonth(state.returnMonth);
      delete state.returnMonth;
      history.replaceState(state, "");
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [applyLinkedMonth]);

  const setMe = useCallback((p: Person) => {
    setMeState(p);
    try {
      localStorage.setItem(ME_KEY, p);
    } catch {}
  }, []);

  // 내가 저장한 rev 의 이어짐: 저장 전 rev → 서버가 준 rev. 옛 rev 로 만든 줄(빠른 연속 수정, 되돌리기)을 내 최신 rev 로 맞춘다
  const myRevs = useRef(new Map<string, Map<number, number>>());
  const rebase = useCallback((table: TableName, row: Revved): Revved => {
    if (row.rev == null) return row;
    const chain = myRevs.current.get(`${table}:${row.id}`);
    let rev = row.rev;
    while (chain?.has(rev)) rev = chain.get(rev)!;
    return rev === row.rev ? row : { ...row, rev };
  }, []);
  const remember = useCallback((table: TableName, sent: Revved[], saved: Revved[]) => {
    for (const s of saved) {
      const before = sent.find((x) => x.id === s.id)?.rev;
      if (before == null || s.rev == null || before === s.rev) continue;
      const key = `${table}:${s.id}`;
      const chain = myRevs.current.get(key) ?? new Map<number, number>();
      chain.set(before, s.rev);
      myRevs.current.set(key, chain);
    }
  }, []);

  /*
   * 저장 대기열 (outbox). 모든 저장은 여기 줄을 서고 한 번에 하나씩 순서대로 나간다
   * (같은 줄을 빠르게 두 번 고쳐도, 외래키 순서도 지켜지게).
   * - 네트워크·서버 문제(RetryableError): 기다렸다가 최대 3번 다시 보낸다. 그래도 안 되면 폰에 보관하고
   *   연결이 돌아오거나 앱으로 돌아올 때 다시 보낸다. 같은 저장을 여러 번 보내도 안전하다:
   *   id 로 upsert 하고, 내용이 같은 수정은 DB 가 건너뛰고(rev 확인 전에), 지운 줄을 또 지우면 0줄이다.
   * - 충돌(ConflictError)·잘못된 값: 다시 보내지 않고 서버 내용으로 다시 읽는다.
   */
  const waiters = useRef(new Map<number, (result: SaveResult) => void>());
  const queuedSeqs = useRef(new Set<number>());
  const quietSeqs = useRef(new Set<number>());
  const recoveredCount = useRef(0);
  const seq = useRef(0);
  const flushing = useRef(false);
  /** 서버에서 계정을 확인했는지 — 저장본으로 연 동안(확인 전)은 보내지 않고 모아 둔다 */
  const verified = useRef(false);
  const persist = useCallback(() => {
    setPending((n) => (outbox.current.length === 0 ? 0 : n > 0 ? outbox.current.length : n));
    if (hasSupabase) saveOutbox(outbox.current);
  }, []);

  /** 지웠는데 서버에 아직 남아 있으면 되살리고 알린다 */
  const verifyDeleted = useCallback(
    async (table: TableName, ids: string[]) => {
      if (!repo || table === "settings") return;
      try {
        const rows = (await repo.loadTable(table, { spendingsFrom: spendingsFrom.current })) as unknown as { id: string }[];
        setData((d) => (d ? applyOpsLocal({ ...d, [table]: rows }, outbox.current.flatMap((p) => p.ops), table) : d));
        if (rows.some((r) => ids.includes(r.id))) toast("지우지 못했어요. 로그인 상태를 확인해 주세요", undefined, { error: true });
      } catch {}
    },
    [repo, toast],
  );

  /** 줄 선 저장을 모두 폰에 보관한 것으로 둔다 */
  const park = useCallback(() => {
    for (const p of outbox.current) {
      queuedSeqs.current.add(p.seq);
      // 기다리던 화면은 '보관'으로 끝났으니, 나중의 거절은 전역 알림으로 알린다
      quietSeqs.current.delete(p.seq);
      waiters.current.get(p.seq)?.("queued");
      waiters.current.delete(p.seq);
    }
    setPending(outbox.current.length);
  }, []);

  const flush = useCallback(async () => {
    if (!repo || flushing.current) return;
    if (hasSupabase && !verified.current) {
      // 계정 확인 전: 폰에 모아 두고(화면에는 이미 반영) 확인되면 보낸다 — 기다리는 쪽은 "보관됨"으로 끝낸다
      park();
      return;
    }
    flushing.current = true;
    try {
      let attempt = 0;
      while (outbox.current.length > 0) {
        // 보내는 중에 로그인이 풀렸다: 같은 계정으로 다시 로그인하면 보낸다
        if (hasSupabase && authEmail.current === null) {
          park();
          return;
        }
        const head = outbox.current[0];
        // 저장을 만든 계정과 지금 로그인한 계정이 다르면 (다른 탭에서 로그아웃·다른 계정 로그인) 보내지 않고 버린다
        if (hasSupabase && (head.email ?? null) !== authEmail.current) {
          outbox.current = outbox.current.slice(1);
          persist();
          queuedSeqs.current.delete(head.seq);
          quietSeqs.current.delete(head.seq);
          if (queuedSeqs.current.size === 0) recoveredCount.current = 0;
          waiters.current.get(head.seq)?.("rejected");
          waiters.current.delete(head.seq);
          continue;
        }
        const sent: Op[] = head.ops.map((o) =>
          o.op === "upsert" ? { ...o, rows: o.rows.map((r) => rebase(o.table, r as Revved) as unknown as Record<string, unknown>) } : o,
        );
        const done = (result: SaveResult) => {
          quietSeqs.current.delete(head.seq);
          outbox.current = outbox.current.filter((p) => p.seq !== head.seq);
          persist();
          const w = waiters.current.get(head.seq);
          waiters.current.delete(head.seq);
          const wasQueued = queuedSeqs.current.delete(head.seq);
          w?.(result);
          if (wasQueued) {
            if (result === "saved") recoveredCount.current++;
            else setToasts((t) => t.filter((item) => !item.queued));
            if (queuedSeqs.current.size === 0) {
              const count = recoveredCount.current;
              recoveredCount.current = 0;
              if (count > 0) {
                const id = ++toastSeq.current;
                setToasts((items) => finishQueuedToasts(items, count, id));
              }
            }
          }
        };
        try {
          const results = await repo.apply(sent);
          // 서버가 받은 줄을 남긴다 (그사이 나간 전체 불러오기가 이것보다 옛 내용이면 다시 얹도록, 최근 100건만)
          const got = results.flatMap((res, i): Op[] => {
            const o = sent[i];
            if (o?.op === "upsert") return res.rows?.length ? [{ ...o, rows: res.rows }] : [];
            return o ? [o] : [];
          });
          landed.current = [...landed.current.slice(-99), { n: ++landedN.current, ops: got }];
          results.forEach((res, i) => {
            const o = sent[i];
            if (o?.op === "upsert" && res.rows) {
              remember(o.table, o.rows as Revved[], res.rows as Revved[]);
              if (res.rows.length) setData((d) => (d ? mergeServer(d, o.table, res.rows as Revved[]) : d));
            }
            // 지우려던 줄보다 적게 지워졌으면: 이미 다른 폰이 지웠거나, 권한이 없어 지워지지 않았다 → 서버 내용으로 확인
            // 지운 줄을 같은 id 로 다시 만들면 rev 가 처음부터라, 지우기 전의 이어짐을 쓰면 충돌로 거절된다
            if (o?.op === "delete") for (const id of o.ids) myRevs.current.delete(`${o.table}:${id}`);
            if (o?.op === "delete" && (res.deleted ?? o.ids.length) < o.ids.length) void verifyDeleted(o.table, o.ids);
          });
          attempt = 0;
          done("saved");
        } catch (e) {
          if (e instanceof RetryableError) {
            if (attempt < MAX_TRIES) {
              await sleep(backoff(attempt++));
              continue;
            }
            // 3번 다 실패: 보관해 두고 멈춘다. 다음 저장·연결 복구·앱 복귀 때 다시 시도
            park();
            return;
          }
          // 기다리는 화면이 남아 있을 때만 그 화면에 알림을 맡긴다(보관으로 끝난 저장은 전역 알림)
          const quiet = waiters.current.has(head.seq) && quietSeqs.current.has(head.seq);
          done(e instanceof ConflictError ? "conflict" : "rejected");
          const tables = [...new Set(head.ops.map((o) => o.table))];
          if (e instanceof ConflictError) {
            if (!quiet) toast("다른 기기에서 먼저 바꿔 저장하지 못했어요. 최신 내용을 확인한 뒤 다시 저장해 주세요", undefined, { error: true, key: "save-conflict" });
            for (const t of tables) await reload(t);
          } else {
            // 서버의 영어 오류 글은 콘솔에만 (사람에게는 무엇을 하면 되는지만)
            console.warn("저장 거절", e);
            if (!quiet) toast("저장하지 못했어요. 바꾼 내용을 확인하고 다시 저장해 주세요", undefined, { error: true, key: "save-rejected" });
            await reload();
          }
        }
      }
    } finally {
      flushing.current = false;
    }
  }, [repo, rebase, remember, persist, park, reload, toast, verifyDeleted]);

  const batchResult = useCallback(
    async (ops: Op[], opts?: { quiet?: boolean }): Promise<SaveResult> => {
      if (!repo) return "rejected";
      const real = ops.filter((o) => (o.op === "upsert" ? o.rows.length > 0 : o.ids.length > 0));
      if (real.length === 0) return "saved";
      setData((d) => (d ? applyOpsLocal(d, real) : d));
      const p: Pending = { seq: ++seq.current, ops: real, email: authEmail.current };
      outbox.current = [...outbox.current, p];
      if (opts?.quiet) quietSeqs.current.add(p.seq);
      persist();
      const settled = new Promise<SaveResult>((resolve) => waiters.current.set(p.seq, resolve));
      void flush();
      return settled;
    },
    [repo, persist, flush],
  );

  const batch = useCallback(async (ops: Op[]) => {
    const result = await batchResult(ops);
    return result === "saved" || result === "queued";
  }, [batchResult]);

  const upsert = useCallback(
    <T extends TableName>(table: T, rows: Row<T>[], opts?: { ignoreDuplicates?: boolean }) => batch([upsertOp(table, rows, opts)]),
    [batch],
  );
  const remove = useCallback((table: TableName, ids: string[]) => batch([deleteOp(table, ids)]), [batch]);

  // 보관해 둔 저장: 로그인한 같은 계정이면 이어서 보내고, 연결이 돌아오면·앱으로 돌아오면 다시 시도
  useEffect(() => {
    verified.current = auth.state === "member" && !auth.saved;
    if (!repo || auth.state !== "member") return;
    authEmail.current = auth.email;
    if (outbox.current.length === 0) {
      const saved = readOutbox<Pending>(auth.email);
      if (saved.length > 0) {
        outbox.current = saved.map((p) => ({ ...p, seq: ++seq.current, email: auth.email }));
        setData((d) => (d ? applyOpsLocal(d, outbox.current.flatMap((x) => x.ops)) : d));
        for (const item of outbox.current) queuedSeqs.current.add(item.seq);
        setPending(outbox.current.length);
      }
    }
    if (auth.saved) return;
    void flush();
    const retry = () => void flush();
    window.addEventListener("online", retry);
    window.addEventListener("focus", retry);
    const timer = window.setInterval(() => {
      if (outbox.current.length > 0) retry();
    }, 30_000);
    return () => {
      window.removeEventListener("online", retry);
      window.removeEventListener("focus", retry);
      window.clearInterval(timer);
    };
  }, [repo, auth, flush]);

  const setMyName = useCallback(
    async (name: string) => {
      if (!repo) return;
      const next = name.trim().slice(0, 20);
      setData((d) => {
        if (!d) return d;
        const has = d.users.some((u) => u.person === me);
        const users = has
          ? d.users.map((u) => (u.person === me ? { ...u, name: next } : u))
          : [...d.users, { id: `local-${me}`, email: "", person: me, name: next }];
        return { ...d, users };
      });
      try {
        await repo.updateMyName(me, next);
      } catch (e) {
        // 서버의 영어 오류 글은 콘솔에만 (사람에게는 무엇을 하면 되는지만)
        console.warn("이름 바꾸기 거절", e);
        toast("이름을 바꾸지 못했어요. 연결을 확인하고 다시 저장해 주세요", undefined, { error: true });
        await reload();
        throw e;
      }
    },
    [repo, me, reload, toast],
  );

  const serverOrder = data?.users.find((u) => u.person === me)?.card_order;
  const cardOrder = (localOrder?.p === me ? localOrder.o : null) ?? serverOrder ?? {};
  const putOrder = useCallback((o: CardOrder) => setData((d) => (d ? { ...d, users: d.users.map((u) => (u.person === me ? { ...u, card_order: o } : u)) } : d)), [me]);
  const setCardOrder = useCallback(
    async (page: ArrangePage, keys: string[] | null) => {
      if (!repo) return;
      const next: CardOrder = { ...cardOrder };
      if (keys) next[page] = keys;
      else delete next[page];
      // 보내는 동안에도 화면은 새 순서 (서버 줄도 같이 바꿔 둔다)
      const mine = { p: me, o: next };
      setLocalOrder(mine);
      putOrder(next);
      try {
        if ((await repo.updateMyCardOrder(me, next)) === "local") {
          writeLocalOrder(mine);
          return;
        }
        writeLocalOrder(null);
        setLocalOrder((cur) => (cur === mine ? null : cur));
      } catch (e) {
        // 순서는 돈이 아니다 — 이 기기에 남겨 화면은 그대로 두고, 다음에 불러올 때 다시 보낸다
        writeLocalOrder(mine);
        toast(`카드 순서를 이 기기에 남겨 두고 다음에 다시 보낼게요 (${e instanceof Error ? e.message : e})`);
      }
    },
    [repo, me, cardOrder, putOrder, toast],
  );
  // 못 보내고 이 기기에 남은 순서(015 전에 옮긴 것 포함)는 서버에 칸이 있으면 다시 보낸다
  const resending = useRef(false);
  useEffect(() => {
    const left = readLocalOrder();
    if (!repo || !left || left.p !== me || serverOrder === undefined || resending.current) return;
    resending.current = true;
    void repo
      .updateMyCardOrder(me, left.o)
      .then((r) => {
        if (r !== "saved") return;
        writeLocalOrder(null);
        setLocalOrder((cur) => (cur?.o === left.o || JSON.stringify(cur) === JSON.stringify(left) ? null : cur));
        putOrder(left.o);
      })
      .catch(() => {
        // 다음에 불러올 때 다시
      })
      .finally(() => {
        resending.current = false;
      });
  }, [repo, me, serverOrder, putOrder]);

  /**
   * 달 플랜 만들기. from 을 주면 그 달에 있던 반복 항목을 원래 플랜 값으로 이어받고(startItems), 없으면 반복 항목으로 새로 만든다.
   */
  const startMonthResult = useCallback(
    async (m: string, opts: { from?: string | null; oneOffs?: boolean } = {}): Promise<SaveResult> => {
      if (!data) return "rejected";
      const row = blankMonth(data, m, opts.from);
      const items = (opts.from ? startItems(data, opts.from, m, { oneOffs: opts.oneOffs }) : snapshotItems(m, data.plan_items)).map(fresh);
      // 달과 항목을 한 트랜잭션으로: 달만 생기고 항목이 빠진 반쪽 달이 남지 않게
      return batchResult([upsertOp("months", [row], { ignoreDuplicates: true }), upsertOp("month_items", items, { ignoreDuplicates: true })]);
    },
    [data, batchResult],
  );

  const startMonth = useCallback(async (m: string, opts?: { from?: string | null; oneOffs?: boolean }) => {
    const result = await startMonthResult(m, opts);
    return result === "saved" || result === "queued";
  }, [startMonthResult]);

  // 새 달이 시작되면 지난 플랜을 이어받아 자동으로 만든다 (앱을 열 때 한 번).
  // 다음 달 플랜에 드는 월급(migrations/023)이 들어온 날에는 다음 달도 미리 — 12/24 월급으로 1월 이체를 하니 1/1 까지 기다릴 수 없다
  const autoStarted = useRef<string | null>(null);
  useEffect(() => {
    // 서버에서 전부 받은 뒤에만 — 달력 표만 왔거나 저장본이면 이미 있는 달을 또 만들 수 있다
    // 켜 둔 채 날이 바뀌었으면 그날 다시 받은 뒤에 — 상대가 이미 만들고 고친 달에 지운 항목을 되살리지 않게
    if (!data || loaded !== "full" || ymd(new Date(lastFull.current)) !== today || (auth.state !== "member" && auth.state !== "demo")) return;
    const s = data.settings;
    const cur = currentMonth(s.cycle_start, today);
    const next = addMonths(cur, 1);
    const early = monthRow(data, cur) && !monthRow(data, next) ? (["a", "b"] as const).find((p) => paydayNextOf(s, p) === true && paydayDate(next, s, p) <= today) : undefined;
    const target = monthRow(data, cur) ? (early ? next : null) : cur;
    if (!target || autoStarted.current === target) return;
    const from = latestMonthBefore(data, target);
    if (!from) return;
    autoStarted.current = target;
    void startMonthResult(target, { from }).then((result) => {
      if (result !== "saved") return;
      const label = (k: string) => `${Number(k.slice(5))}월`;
      toast(
        early
          ? `${nameOf(s, early)} 월급이 들어와서 ${label(target)} 플랜을 ${label(from)} 플랜으로 미리 만들었어요`
          : `${label(cur)}이 시작돼서 ${label(from)} 플랜을 이어받았어요`,
      );
    });
  }, [data, loaded, auth.state, today, startMonthResult, toast]);

  const toggleCheck = useCallback(
    async (c: Omit<Check, "done_at" | "done_by">, done: boolean) => {
      haptic(done ? [12, 40, 12] : 8);
      if (done) setDoneSeq((n) => n + 1);
      return done ? upsert("checks", [{ ...c, done_at: new Date().toISOString(), done_by: me }]) : remove("checks", [c.id]);
    },
    [upsert, remove, me],
  );

  const togglePaid = useCallback(
    async (item: MonthItem) => {
      const paid = !item.paid;
      haptic(paid ? [12, 40, 12] : 8);
      if (paid) setDoneSeq((n) => n + 1);
      // 완료를 취소하면 적어 둔 실제 금액도 지운다 (다시 완료할 때는 플랜 금액부터). 지운 금액은 되돌리기로 살린다
      const ok = await upsert("month_items", [{ ...item, paid, paid_at: paid ? new Date().toISOString() : null, paid_by: paid ? me : null, paid_amount: paid ? item.paid_amount ?? null : null }]);
      if (ok && !paid && item.paid_amount != null) toast(`완료를 취소해서 적어 둔 실제 금액 ${num(item.paid_amount)}원을 지웠어요`, () => void upsert("month_items", [item]));
      return ok;
    },
    [upsert, me, toast],
  );

  // 화면에는 각자 계정의 이름을 쓰고, 결혼 준비로 옮긴 지출은 뺀다 (계산과 저장은 원본 data 로)
  const view = useMemo(() => (data ? { ...withUserNames(data), spendings: householdSpendings(data) } : null), [data]);
  const moved = useMemo(() => {
    const ids = new Set(data?.wedding_payments.map((p) => p.spending_id));
    return new Map((data?.spendings ?? []).filter((s) => ids.has(s.id)).map((s) => [s.id, s]));
  }, [data]);

  const value: Store = {
    auth,
    data: view,
    moved,
    loaded,
    error,
    me,
    setMe,
    month,
    setMonth,
    setLinkedMonth,
    calDay,
    setCalDay,
    spendingsSince: loaded === "calendar" ? null : spendingsSince,
    today,
    reload,
    exportSpendings,
    loadHistory,
    loadSpendingsFrom,
    upsert,
    remove,
    batch,
    batchResult,
    pending,
    latest,
    unsent: () => outbox.current.length,
    startMonth,
    startMonthResult,
    toggleCheck,
    togglePaid,
    doneSeq,
    setMyName,
    cardOrder,
    setCardOrder,
    toasts,
    toast,
    dismissToast,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
