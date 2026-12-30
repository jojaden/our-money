"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Data, Person, ReviewField, Spending } from "@/lib/types";
import { useData } from "@/lib/store";
import { paidTwin, weddingShown } from "@/lib/wedding";
import { addMonths, currentMonth, periodOf } from "@/lib/calc";
import { eul, parseYmd, ro, ymd } from "@/lib/format";
import { guessFromMemo } from "@/lib/categories";
import { appCan, onApp, toApp, type AppExpect, type AppSpend } from "@/lib/native";
import { eventTasks, useTasks, type Task } from "./tasks";
import { MAX_SPENDING } from "./ds/logic";

/** DB 가 받는 할부 개월 (spendings.installment_months check) */
const MAX_MONTHS = 60;

/** 결제 알림과 맞춰 볼 이름·카드 끝자리 — 폰 알림에 "관리비 230,000원이 나갔어요"처럼 쓰인다 */
function expectOf(t: Task, data: Data): AppExpect | null {
  if (t.done || t.amount <= 0) return null;
  const base = { key: t.key, kind: t.kind, amount: t.amount, due: t.due, method: null, last4: null };
  switch (t.kind) {
    case "pay": {
      const i = t.item!;
      if (i.method === "cash") return null;
      const card = i.method === "card_auto" ? data.accounts.find((a) => a.id === i.card_id) : undefined;
      return { ...base, title: i.name, method: i.method, last4: card?.last4 ?? null, cardName: card?.name ?? null };
    }
    case "card":
      return { ...base, title: `${t.bill!.card.name} 카드값` };
    case "transfer":
      return { ...base, title: `${ro(t.to ?? "")} 옮길 돈` };
    default:
      return { ...base, title: t.title };
  }
}

/** 이름에서 글자·숫자만 소문자로 (폰 core notice/Match.kt 의 norm 과 같다) */
const norm = (s: string) => s.replace(/\(주\)|㈜|주식회사/g, "").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

/** 알림에서 카드 찾기: 끝 4자리가 같은 카드, 없으면 알림 글에 이름이 들어 있는 카드 (토스처럼 번호 없이 카드 이름만 보일 때). 이름이 여럿 맞으면 긴 이름 */
function cardOf(data: Data, n: AppSpend, archived = false) {
  const cards = data.accounts.filter((a) => a.kind === "card" && (archived || !a.archived));
  const byNo = n.last4 ? cards.find((a) => a.last4 === n.last4) : undefined;
  if (byNo || n.last4 || !n.hint) return byNo;
  const hint = norm(n.hint);
  return cards
    .filter((a) => norm(a.name).length >= 3 && hint.includes(norm(a.name)))
    .sort((x, y) => norm(y.name).length - norm(x.name).length)[0];
}

/** 결제 알림으로 적는 카드 지출 — 아는 칸은 채우고 모르는 칸은 "확인 필요"(review, supabase/migrations/010)로 */
function spendOf(data: Data, all: Data, me: Person, n: AppSpend): Spending {
  const card = cardOf(data, n);
  const memo = n.merchant ?? "";
  // 같은 가게의 지난 기록이 있으면 분류·누구 돈을 그대로 따른다
  const g = guessFromMemo(data, memo);
  const date = ymd(new Date(n.at));
  const dup = all.spendings.some((s) => s.date === date && s.amount === n.amount && s.pay_kind === "card" && (!card || s.account_id === card.id));
  // 할부는 DB 가 받는 1~60개월만 — 그 밖이면 일시불로 두고 확인 필요
  const months = n.months !== null && n.months >= 1 && n.months <= MAX_MONTHS ? n.months : null;
  const review: ReviewField[] = [];
  if (!card) review.push("card");
  if (!g.category_id) review.push("category");
  if (!g.from) review.push("owner");
  if (months === null) review.push("installment");
  if (!memo) review.push("merchant");
  const row: Spending = {
    id: n.id,
    date,
    amount: n.amount,
    category_id: g.category_id,
    pay_kind: "card",
    account_id: card?.id ?? null,
    owner: g.from?.owner ?? card?.owner ?? me,
    paid_by: card && card.owner !== "joint" ? card.owner : me,
    memo,
    created_at: new Date().toISOString(),
    source: "notification",
    installment_months: months ?? 1,
    review,
  };
  // 냈다고 먼저 적은 결혼 준비 결제의 알림이 늦게 왔을 수도 있다 — 저절로 잇지 않고 사람이 보고 옮긴다
  if (dup || paidTwin(all, row)) review.push("duplicate");
  return row;
}

/** 취소 알림이 가리키는 원래 기록 — 같은 금액의 카드 기록 중 60일 안에서 가장 최근 (카드·가게 이름을 알면 그것도 같아야) */
function canceledOf(data: Data, n: AppSpend): Spending | undefined {
  const card = cardOf(data, n, true);
  const to = ymd(new Date(n.at));
  const from = ymd(new Date(parseYmd(to).getTime() - 60 * 86_400_000));
  return data.spendings
    .filter((s) => s.pay_kind === "card" && s.amount === n.amount && s.date >= from && s.date <= to && (!card || s.account_id === card.id) && (!n.merchant || s.memo.trim() === n.merchant))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
}

/**
 * 안드로이드 앱 안에서만: 결제 알림 맞추기의 웹 쪽 (폰 쪽은 apps/mobile notice/Matching.kt).
 * - 이번 달·지난달의 남은 할 일(고정비·저축 납부, 카드값, 옮길 돈, 정산, 낼 돈이 있는 할 일)을 앱에 넘긴다 — 바뀔 때만.
 * - 열 때와 앱으로 돌아올 때 맞춘 것을 받아 체크하고, "결제 알림으로 체크했어요 · 되돌리기"를 보인다 (디자인 README "알려 주는 법").
 *   그 사이 다른 폰에서 이미 체크했으면 건너뛴다. 받은 것은 체크 여부와 상관없이 앱에서 지운다.
 * - 할 일과 맞지 않은 카드 결제는 가계부에 "확인 필요"로 적고(아는 칸은 채움), 취소 알림은 원래 기록에 "승인 취소 알림"을 단다.
 */
export function NoticeSync() {
  const { data, today, me, toast, toggleCheck, upsert, remove, latest: raw } = useData();
  const month = currentMonth(data.settings.cycle_start, today);
  const cur = useTasks(month);
  const prev = useTasks(addMonths(month, -1));
  const all = useMemo(() => {
    const p = periodOf(month, data.settings.cycle_start);
    return [...cur.tasks, ...cur.fixed, ...prev.tasks, ...prev.fixed, ...eventTasks(data, p.start, p.last, toggleCheck)];
  }, [cur, prev, data, month, toggleCheck]);
  const latest = useRef(all);
  const latestData = useRef(data);
  useEffect(() => {
    latest.current = all;
    latestData.current = data;
  });

  const expects = useMemo(() => all.map((t) => expectOf(t, data)).filter((e): e is AppExpect => e !== null), [all, data]);
  const sent = useRef("");
  /** 저장이 끝나지 않은 지출 — 그 사이 앱이 또 보내도 앱에서 지우지 않는다 (저장이 거절되면 다시 받아야 한다) */
  const saving = useRef(new Set<string>());
  useEffect(() => {
    if (!appCan("match")) return;
    const s = JSON.stringify(expects);
    if (s === sent.current) return;
    sent.current = s;
    toApp({ type: "expect", items: expects });
  }, [expects]);

  useEffect(() => {
    if (!appCan("match")) return;
    const off = onApp(({ items, spends }) => {
      const done: { key: string; title: string }[] = [];
      for (const m of items) {
        const t = latest.current.find((x) => x.key === m.key);
        if (t && !t.done) {
          t.toggle();
          done.push({ key: m.key, title: m.title });
        }
      }
      const d = latestData.current;
      // 결혼 준비로 옮긴 기록은 data 에 없다 — 같은 알림을 또 적거나 취소를 놓치지 않게 모두 본다
      const all = raw() ?? d;
      // 이미 적은 것(앱이 지우기 전에 다시 보낸 것)은 건너뛰고, DB 가 받지 않는 금액은 버린다
      const rows = spends
        .filter((n) => !n.cancel && !all.spendings.some((s) => s.id === n.id) && Number.isInteger(n.amount) && n.amount >= 1 && n.amount <= MAX_SPENDING)
        .map((n) => spendOf(d, all, me, n));
      const canceled = spends.filter((n) => n.cancel).map((n) => canceledOf(all, n)).filter((s): s is Spending => Boolean(s));
      // 체크(보낼 저장에 바로 들어간다)·취소·건너뛴 것은 앱에서 바로 지우고, 새로 적는 지출은 저장이 끝난 뒤에 지운다
      // (저장이 거절되면 앱에 남아 다음에 다시 받는다)
      const writing = new Set(rows.map((r) => r.id));
      toApp({ type: "applied", ids: [...items.map((m) => m.id), ...spends.map((n) => n.id).filter((id) => !writing.has(id) && !saving.current.has(id))] });
      if (done.length > 0) {
        const what = done.length > 1 ? `${done[0].title} 외 ${done.length - 1}건을` : eul(done[0].title);
        toast(`${what} 결제 알림으로 체크했어요`, () => {
          for (const x of done) latest.current.find((t) => t.key === x.key && t.done)?.toggle();
        });
      }
      if (rows.length > 0) {
        const check = rows.filter((r) => r.review!.length > 0).length;
        for (const id of writing) saving.current.add(id);
        void upsert("spendings", rows).then((ok) => {
          for (const id of writing) saving.current.delete(id);
          if (!ok) return;
          toApp({ type: "applied", ids: [...writing] });
          toast(`결제 알림으로 지출 ${rows.length}건을 적었어요${check > 0 ? ` · 확인 필요 ${check}건` : ""}`, () => void remove("spendings", rows.map((r) => r.id)));
        });
      }
      if (canceled.length > 0) {
        // 옮긴 기록의 확인 표시는 결혼 준비 화면에만 나온다
        const hidden = !weddingShown(d.settings) && canceled.some((s) => all.wedding_payments?.some((p) => p.spending_id === s.id));
        // 지우지 않고 "승인 취소 알림"만 단다 — 사람이 보고 지운다 (되돌리기는 원래 줄로)
        void upsert("spendings", canceled.map((s) => ({ ...s, review: [...new Set([...(s.review ?? []), "canceled" as const])] }))).then((ok) => {
          if (ok) toast(`카드 취소 알림이 와서 ${canceled.length}건에 확인 표시를 달았어요${hidden ? " · 설정에서 결혼 준비를 켜면 볼 수 있어요" : ""}`, () => void upsert("spendings", canceled.map((s) => ({ ...s, review: s.review ?? [] }))));
        });
      }
    });
    const ask = () => toApp({ type: "matches" });
    ask();
    window.addEventListener("ourmoney-resume", ask);
    return () => {
      off();
      window.removeEventListener("ourmoney-resume", ask);
    };
  }, [toast, me, upsert, remove, raw]);

  return null;
}
