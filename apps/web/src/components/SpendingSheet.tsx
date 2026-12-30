"use client";

import { Label } from "./ds/Label";
import { Input } from "./ds/Input";
import { DateField } from "./ds/DateField";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { Icon } from "./ds/Icon";
import type { Account, Data, Owner, PayKind, Spending } from "@/lib/types";
import { PAY_KIND_LABEL, REVIEW_LABEL } from "@/lib/types";
import { useData, type SaveResult } from "@/lib/store";
import { upsertOp } from "@/lib/repo";
import { hasLivingReserve, installmentShare, monthOf, nameOf } from "@/lib/calc";
import { remainOf } from "@/lib/receipt";
import { categoryVisual, guessFromMemo, presetsOf, type Preset } from "@/lib/categories";
import { spendingMemos, suggest } from "@/lib/suggest";
import { Suggest } from "./Suggest";
import { num, parseYmd, rase, shortDate, ymd } from "@/lib/format";
import { haptic } from "@/lib/native";
import { CategoryIcon } from "./ui";
import { PersonMark } from "./ds/PersonMark";
import { afterSheet } from "./ds/Layer";
import { Sheet } from "./ds/Sheet";
import { Segmented } from "./ds/Segmented";
import { RadioGroup, radioTab } from "./ds/RadioGroup";
import { amountError, MAX_SPENDING } from "./ds/logic";
import { InlineAlert } from "./ds/InlineAlert";
import { MoveBox } from "./wedding/MoveBox";
import { AmountInput } from "./ds/AmountInput";
import { still, tokens } from "./Morph";
import { MiniCard } from "./pass";
import { useReceipt } from "./Receipt";
import { Button } from "./ds/Button";

type SaveFailure = Extract<SaveResult, "rejected" | "conflict">;

const LAST_CARD = "our-money-last-card";
const MINE = "__mine";
/** 고를 수 있는 할부 개월 (DB 는 1~60) */
const INSTALLMENTS = [1, 2, 3, 4, 5, 6, 10, 12, 24];

function shiftDay(date: string, n: number) {
  const d = parseYmd(date);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

export function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `sp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function SpendingSheet({ open, session, onOpenChange, editing, host }: { open: boolean; session: number; onOpenChange: (v: boolean) => void; editing?: Spending; /** 시트 대신 판으로 열 자리 (ds/Sheet) */ host?: HTMLElement | null }) {
  const { data, me, today, upsert, batchResult, remove, toast } = useData();
  const receipt = useReceipt();
  const s = data.settings;
  const cards = useMemo(() => data.accounts.filter((a) => a.kind === "card" && !a.archived).sort((a, b) => a.sort - b.sort), [data.accounts]);
  const banks = useMemo(
    () => data.accounts.filter((a) => a.kind === "bank" && !a.archived && (a.owner === "joint" || a.owner === me)).sort((a, b) => a.sort - b.sort),
    [data.accounts, me],
  );
  const categories = useMemo(() => [...data.categories].sort((a, b) => a.sort - b.sort), [data.categories]);
  const presets = useMemo(() => presetsOf(data, today), [data, today]);

  const [amountValue, setAmount] = useState<number | null>(null);
  const amount = amountValue ?? 0;
  const [category, setCategory] = useState<string | null>(null);
  const [payKind, setPayKind] = useState<PayKind>("card");
  const [account, setAccount] = useState<string | null>(null);
  const [owner, setOwner] = useState<Owner>(me);
  const [date, setDate] = useState(today);
  const [memo, setMemo] = useState("");
  const [months, setMonths] = useState(1);
  const [eventId, setEventId] = useState<string | null>(null);
  // 사용자가 직접 고른 항목은 자동으로 덮어쓰지 않는다
  const [touched, setTouched] = useState({ category: false, owner: false, pay: false });
  const [autoCat, setAutoCat] = useState(false);
  const [autoOwner, setAutoOwner] = useState(false);
  // 자주 쓰는 지출 버튼으로 시작한 기록인지 (spendings.source)
  const [fromPreset, setFromPreset] = useState(false);
  // 누른 자주 쓰는 지출 — 그 칸을 고른 것으로 보이고, 채운 내용을 금액 아래에 알린다
  const [picked, setPicked] = useState<Preset | null>(null);
  // 저장을 서버가 거절하면(연결 문제가 아닌 거절·다른 폰이 먼저 고침) 적던 내용으로 시트를 다시 연다
  const [restore, setRestore] = useState<{ row: Spending; why: SaveFailure; session: number } | null>(null);
  // 다시 연 시트인지(와 그 이유) — 안에 이유 한 줄을 두고, 수정이면 다시 불러온 줄의 rev 로 저장한다
  const [failed, setFailed] = useState<SaveFailure | null>(null);
  // "하나 더"로 다음 기록을 적는 사이 앞 기록이 거절됐을 때 — 적던 내용을 지우지 않고 시트 안에 알린다(전역 알림은 입력 칸을 가린다)
  const [lost, setLost] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const big = useRef<HTMLDivElement>(null);
  const invalid = amountError(amountValue, MAX_SPENDING, 1) ?? (amountValue === null ? "금액을 적어 주세요." : null);
  // 저장이 끝나기를 기다리는 사이 적은 내용 (하나 더 → 실패했을 때 지우지 않으려고)
  const live = useRef({ open: false, session, dirty: false });
  const latestSave = useRef(0);
  useLayoutEffect(() => {
    live.current = { open, session, dirty };
  });

  /** 결제수단으로 누구 돈인지 추측: 공동 카드·공동 통장이면 공동, 아니면 그 사람(내 지갑은 나) */
  const inferOwner = (kind: PayKind, acc: string | null): Owner => {
    if (!acc || acc === MINE) return me;
    const a = data.accounts.find((x) => x.id === acc);
    if (!a) return me;
    return a.owner;
  };

  const applyPay = (kind: PayKind, acc: string | null, ownerTouched = touched.owner) => {
    setPayKind(kind);
    setAccount(acc);
    if (!ownerTouched) {
      const o = inferOwner(kind, acc);
      setOwner(o);
      setAutoOwner(o !== me);
    }
  };

  // 열 때 한 번만 채운다 — 열린 동안 다시 불러오기(다른 앱 다녀오기·상대 변경)로 cards 가 바뀌어도 적던 값을 덮지 않게
  const filled = useRef<number | null>(null);
  useEffect(() => {
    if (!open) {
      filled.current = null;
      return;
    }
    if (filled.current === session) return;
    filled.current = session;
    setTried(false);
    setLost(null);
    setFailed(restore?.session === session ? restore.why : null);
    if (restore?.session === session) {
      const r = restore.row;
      setAmount(r.amount);
      setCategory(r.category_id);
      setPayKind(r.pay_kind);
      setAccount(r.account_id ?? (r.pay_kind === "cash" ? MINE : null));
      setOwner(r.owner);
      setDate(r.date);
      setMemo(r.memo);
      setMonths(r.installment_months ?? 1);
      setEventId(r.event_id ?? null);
      setTouched({ category: true, owner: true, pay: true });
      setAutoCat(false);
      setAutoOwner(false);
      setFromPreset(r.source === "preset");
      setPicked(null);
      setRestore(null);
      return;
    }
    if (editing) {
      setAmount(editing.amount);
      setCategory(editing.category_id);
      setPayKind(editing.pay_kind);
      setAccount(editing.account_id ?? (editing.pay_kind === "cash" ? MINE : null));
      setOwner(editing.owner);
      setDate(editing.date);
      setMemo(editing.memo);
      setMonths(editing.installment_months ?? 1);
      setEventId(editing.event_id ?? null);
      setTouched({ category: true, owner: true, pay: true });
      setAutoCat(false);
      setAutoOwner(false);
      return;
    }
    // 새 기록: 기본은 '내가 내 카드로 쓴 돈'
    let last: string | null = null;
    try {
      last = localStorage.getItem(LAST_CARD);
    } catch {}
    const mine = cards.find((c) => c.owner === me);
    const lastCard = cards.find((c) => c.id === last);
    const card = mine ?? lastCard ?? cards[0];
    setAmount(null);
      setTried(false);
    setCategory(null);
    setPayKind("card");
    setAccount(card?.id ?? null);
    setOwner(card && card.owner === "joint" ? "joint" : me);
    setDate(today);
    setMemo("");
    setMonths(1);
    setEventId(null);
    setTouched({ category: false, owner: false, pay: false });
    setAutoCat(false);
    setAutoOwner(Boolean(card && card.owner === "joint"));
    setFromPreset(false);
    setPicked(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, session, editing, cards, today, me]);

  const onMemo = (v: string) => {
    setMemo(v);
    const g = guessFromMemo(data, v);
    if (!touched.category) {
      setCategory(g.category_id);
      setAutoCat(Boolean(g.category_id));
    }
    // 같은 곳에서 쓴 적이 있으면 그때 결제수단을 따른다
    if (g.from && !touched.pay && g.from.memo.trim() === v.trim()) {
      applyPay(g.from.pay_kind, g.from.account_id ?? (g.from.pay_kind === "cash" ? MINE : null));
    }
  };

  const applyPreset = (p: Preset) => {
    setFromPreset(true);
    setMemo(p.memo);
    setAmount(p.amount);
    setCategory(p.category_id);
    setAutoCat(Boolean(p.category_id));
    const acc = p.account_id ?? (p.pay_kind === "cash" ? MINE : null);
    setPayKind(p.pay_kind);
    setAccount(acc);
    // 상대방 용돈으로 쓴 기록이었으면 내 용돈으로 바꾼다
    const o: Owner = p.owner === "joint" ? "joint" : me;
    setOwner(o);
    setAutoOwner(o === "joint");
    setTouched({ category: false, owner: false, pay: false });
  };

  // 메모 추천: 새로 쓸 때만. 고르면 그때 분류·결제수단·누구 돈까지, 금액은 아직 안 적었을 때만
  const memoIdeas = editing ? [] : suggest(spendingMemos(data), memo, { keepExact: true });
  const pickMemo = (sp: Spending) => {
    const typed = amount;
    applyPreset({ memo: sp.memo.trim(), category_id: sp.category_id, pay_kind: sp.pay_kind, account_id: sp.account_id, owner: sp.owner, amount: sp.amount, count: 1 });
    // 자주 쓰는 지출 버튼으로 쓴 기록(source preset)은 아니다
    setFromPreset(false);
    setPicked(null);
    if (typed > 0) setAmount(typed);
  };

  const changeKind = (k: PayKind) => {
    setTouched((t) => ({ ...t, pay: true }));
    if (k === "card") {
      const c = cards.find((x) => x.owner === (owner === "joint" ? "joint" : owner)) ?? cards[0];
      applyPay(k, c?.id ?? null);
    } else if (k === "cash") {
      applyPay(k, owner === "joint" ? banks.find((b) => b.owner === "joint")?.id ?? MINE : MINE);
    } else {
      applyPay(k, banks.find((b) => b.owner === (owner === "joint" ? "joint" : me))?.id ?? banks[0]?.id ?? null);
    }
  };

  const changeAccount = (acc: string) => {
    setTouched((t) => ({ ...t, pay: true }));
    applyPay(payKind, acc);
  };

  const changeOwner = (o: Owner) => {
    setOwner(o);
    setAutoOwner(false);
    setTouched((t) => ({ ...t, owner: true }));
    // 카드도 그 사람 것으로 맞춘다 (이미 맞으면 그대로)
    if (payKind === "card" && !touched.pay) {
      const current = cards.find((c) => c.id === account);
      if (!(current && current.owner === o)) {
        const match = cards.find((c) => c.owner === o);
        if (match) setAccount(match.id);
      }
    }
  };

  const accountOptions =
    payKind === "card"
      ? cards.map((c) => ({ value: c.id, label: c.name, card: c as Account | undefined }))
      : [
          ...banks.map((b) => ({ value: b.id, label: payKind === "cash" ? `${b.name}에서 뽑은 현금` : b.name, card: undefined })),
          ...(payKind === "cash" ? [{ value: MINE, label: "내 지갑", card: undefined }] : []),
        ];

  const spendingMonth = monthOf(date, s.cycle_start);
  const reserveEvents = owner === "joint"
    ? data.events.filter((event) => hasLivingReserve(event) && monthOf(event.start_date, s.cycle_start) === spendingMonth)
      .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.title.localeCompare(b.title))
    : [];
  const eventAvailable = reserveEvents.some((event) => event.id === eventId);
  const keepExistingLink = owner === "joint" && editing?.event_id === eventId && editing?.date === date;
  const linkedEventId = eventAvailable || keepExistingLink ? eventId : null;

  // 기록하면 남는 금액 미리보기
  const preview = useMemo(() => {
    if (amount <= 0) return null;
    const row = buildRow();
    return remainingText(data, row);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount, owner, date, data, payKind, months]);

  function buildRow(): Spending {
    const acc = account && account !== MINE ? data.accounts.find((a) => a.id === account) : null;
    const samePayment = editing && editing.pay_kind === payKind && editing.account_id === (acc?.id ?? null);
    const paidBy = samePayment ? editing.paid_by : acc && acc.owner !== "joint" ? acc.owner : me;
    return {
      id: editing?.id ?? newId(),
      date,
      amount,
      category_id: category,
      pay_kind: payKind,
      account_id: acc?.id ?? null,
      owner,
      paid_by: paidBy,
      memo: memo.trim(),
      created_at: editing?.created_at ?? new Date().toISOString(),
      installment_months: payKind === "card" ? months : 1,
      ...(linkedEventId || editing?.event_id ? { event_id: linkedEventId } : {}),
      // 자동 기록을 사람이 보고 저장하면 확인 끝 (010 전 DB 에 보내지 않게 확인할 게 있던 기록만)
      ...(editing?.review?.length ? { review: [] } : {}),
      // 고칠 때는 읽은 rev 를 그대로 (다른 폰이 그사이 고쳤으면 서버가 거절), 새 기록은 어떻게 시작했는지.
      // 거절 뒤 다시 연 수정은 사람이 이유를 보고 다시 저장하는 것이라 다시 불러온 줄의 rev 로 (지워졌으면 처음 rev — 내 내용으로 되살린다)
      ...(editing
        ? { rev: failed ? data.spendings.find((x) => x.id === editing.id)?.rev ?? editing.rev : editing.rev }
        : { source: fromPreset ? "preset" : "manual" }),
    };
  }

  /** more: 저장하고 시트를 닫지 않는다 — 카드·날짜·누구 돈은 그대로 두고 금액·메모·분류만 비운다 (몰아서 적을 때) */
  const save = async (more = false) => {
    if (invalid) {
      setTried(true);
      if (amount > MAX_SPENDING) {
        haptic([8, 40, 8]);
        if (!still()) {
          big.current?.animate(
            [{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(5px)" }, { transform: "translateX(-3px)" }, { transform: "translateX(0)" }],
            { duration: tokens().swap, easing: tokens().out },
          );
        }
      }
      requestAnimationFrame(() => document.getElementById("sp-amount")?.focus());
      return;
    }
    const row = buildRow();
    const attempt = ++latestSave.current;
    // 앞 기록 거절 안내는 다음 저장을 시작하면 지운다(이 저장도 거절되면 다시 띄운다)
    setLost(null);
    if (payKind === "card" && row.account_id) {
      try {
        localStorage.setItem(LAST_CARD, row.account_id);
      } catch {}
    }
    haptic(14);
    if (more && !editing) {
      live.current = { ...live.current, dirty: false };
      setAmount(null);
      setTried(false);
      setMemo("");
      setCategory(null);
      setAutoCat(false);
      setMonths(1);
      setEventId(null);
      setFromPreset(false);
      setPicked(null);
      setTouched((t) => ({ ...t, category: false }));
      document.getElementById("sp-amount")?.focus({ preventScroll: true });
      document.querySelector(".sheet-body")?.scrollTo({ top: 0, behavior: still() ? "auto" : "smooth" });
    } else {
      // 결과가 다시 그리기보다 먼저 올 수 있어 닫힘을 바로 적어 둔다(아래 '그사이 다시 열렸나' 판단용)
      live.current.open = false;
      onOpenChange(false);
    }
    // 거절·충돌은 이 시트가 안에서 알린다(quiet) — 전역 오류 알림이 다시 연 시트의 분류 버튼을 가리지 않게
    const result = await batchResult([upsertOp("spendings", [row])], { quiet: true });
    if (result === "rejected" || result === "conflict") {
      const what = `${num(row.amount)}원${row.memo ? ` · ${row.memo}` : ""}`;
      const message = editing ? `${what} 기록의 수정은 저장하지 못했어요. 그 기록을 다시 열어 고쳐 주세요.` : `${what} 기록은 저장하지 못했어요. 다시 적어 주세요.`;
      const superseded = () => live.current.session !== session || latestSave.current !== attempt;
      const report = () => {
        if (live.current.open) setLost(message);
        else toast(message, undefined, { error: true });
      };
      if (superseded() || (live.current.open && (!more || live.current.dirty))) {
        report();
        return;
      }
      // 닫는 동안 다른 기록을 열어도 처음 저장의 입력값을 가져오지 않는다.
      if (more) onOpenChange(false);
      afterSheet(() => {
        if (superseded()) {
          report();
          return;
        }
        setRestore({ row, why: result, session });
        onOpenChange(true);
      });
      return;
    }
    if (result === "queued") {
      if (editing) {
        toast(`${num(row.amount)}원 수정을 이 기기에 보관했어요 · 연결되면 자동으로 보내요`, undefined, {
          queued: `${num(row.amount)}원 수정을 보냈어요`,
        });
      } else receipt(data, row, "queued");
      return;
    }
    if (editing) toast(`수정했어요 · ${remainingText(data, row)}`);
    else receipt(data, row);
  };

  const del = async () => {
    if (!editing) return;
    const backup = editing;
    haptic([8, 30, 8]);
    onOpenChange(false);
    if (!(await remove("spendings", [editing.id]))) return;
    toast("기록을 지웠어요", () => void upsert("spendings", [backup]));
  };

  const dateChoice = date === today ? "today" : date === shiftDay(today, -1) ? "yesterday" : date === shiftDay(today, -2) ? "2days" : "other";
  const payName = accountOptions.find((a) => a.value === (account ?? ""))?.label ?? PAY_KIND_LABEL[payKind];
  const ownerAcc = account && account !== MINE ? data.accounts.find((a) => a.id === account) : null;

  // 적던 내용이 있으면 바깥 누르기·끌어내리기로 닫히지 않게 (새 기록은 금액·메모를 적었을 때, 수정은 원래 값에서 바뀌었을 때)
  const dirty = editing
    ? amount !== editing.amount ||
      category !== editing.category_id ||
      payKind !== editing.pay_kind ||
      account !== (editing.account_id ?? (editing.pay_kind === "cash" ? MINE : null)) ||
      owner !== editing.owner ||
      linkedEventId !== (editing.event_id ?? null) ||
      date !== editing.date ||
      memo !== editing.memo ||
      months !== (editing.installment_months ?? 1)
    : amount > 0 || memo.trim() !== "" || linkedEventId !== null;

  return (
    <Sheet
      open={open}
      page
      host={host}
      onOpenChange={onOpenChange}
      keep={dirty}
      onBlocked={() => toast("적던 내용이 있어요 · 저장하거나 닫은 뒤에 눌러 주세요", undefined, { key: "pane-blocked" })}
      title={editing ? "기록 수정" : "얼마 썼나요?"}
      headerAction={
        editing && (
          <Button variant="danger" size="sm" onClick={() => void del()}>
            <Icon icon={Trash2} /> 삭제
          </Button>
        )
      }
      footer={
        <>
          {/* 장보기처럼 몰아서 적을 때: 저장하고 시트를 그대로 둔다 */}
          {!editing && (
            <Button variant="tinted" onClick={() => void save(true)}>
              하나 더
            </Button>
          )}
        <Button size="lg" block aria-live="polite" onClick={() => save()}>
          {editing ? (
            "저장"
          ) : amount > 0 ? (
            `${num(amount)}원 기록하기`
          ) : (
            "기록하기"
          )}
        </Button>
        </>
      }
    >
      {failed && (
        <InlineAlert error>
          {failed === "conflict"
            ? "다른 기기에서 먼저 고쳐서 내 수정은 저장되지 않았어요. 적던 내용은 그대로 두었으니 확인하고 다시 저장해 주세요."
            : editing
              ? "내 수정은 저장되지 않았어요. 적던 내용은 그대로 두었으니 확인하고 다시 저장해 주세요."
              : "기록이 저장되지 않았어요. 적던 내용은 그대로 두었으니 확인하고 다시 기록해 주세요."}
        </InlineAlert>
      )}
      {lost && <InlineAlert error>{lost}</InlineAlert>}
      {editing?.review?.length ? <InlineAlert>{reviewText(editing.review)}</InlineAlert> : null}
      {editing && !dirty && <MoveBox key={editing.id} spending={editing} onMoved={() => onOpenChange(false)} />}
      <Label className="sr-only" htmlFor="sp-amount">
        금액 (원)
      </Label>
      <div className="bigamount" ref={big}>
        <AmountInput
          bare
          className=""
          id="sp-amount"
          placeholder="0"
          enterKeyHint="done"
          value={amountValue}
          onChange={setAmount}
          error={tried && invalid ? "sp-amount-error" : undefined}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
          }}
        />
        <span className="unit" aria-hidden="true">원</span>
      </div>
      {tried && invalid && <p className="cap-hint" id="sp-amount-error">{invalid}</p>}
      {picked ? (
        <div className="picked" role="status">
          {amount === picked.amount && <p>지난번에 쓴 금액이에요. 다르면 눌러서 고쳐요</p>}
          <p className="to">
            <PersonMark owner={owner} size={16} />
            {[owner === "joint" ? "공동 생활비" : `${nameOf(s, owner)} 용돈`, payName, dateChoice === "today" ? "오늘" : shortDate(date)].join(" · ")}
          </p>
        </div>
      ) : (
      <div className="quick">
        {[10_000, 50_000, 100_000].map((v) => (
          <button key={v} type="button" onClick={() => setAmount(amount + v)}>
            +{v / 10_000}만
          </button>
        ))}
        {amount > 0 && (
          <button type="button" onClick={() => setAmount(0)}>
            지우기
          </button>
        )}
      </div>
      )}

      {!editing && presets.length > 0 && (
        <div className="field" style={{ marginTop: 22 }}>
          <span className="label">자주 쓰는 지출</span>
          <div className="presets">
            {presets.map((p) => {
              const cat = data.categories.find((c) => c.id === p.category_id);
              return (
                <button key={p.memo} type="button" className="preset" aria-pressed={picked?.memo === p.memo} onClick={() => {
                  applyPreset(p);
                  setPicked(p);
                }}>
                  <CategoryIcon visual={categoryVisual(cat?.name)} size="sm" />
                  <span style={{ minWidth: 0 }}>
                    <span className="t" style={{ display: "block" }}>
                      {p.memo}
                    </span>
                    <span className="s" style={{ display: "block" }}>
                      {num(p.amount)}원
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="field" style={{ marginTop: 22 }}>
        <Label htmlFor="sp-memo">어디에 썼나요</Label>
        <Suggest items={memoIdeas} onPick={(x) => pickMemo(x.item)} label="메모 추천">
          <Input id="sp-memo" className="input" placeholder="예: 이마트, 배달의민족, 커피" value={memo} onChange={(e) => onMemo(e.target.value)} clear={{ label: "메모 지우기", onClear: () => onMemo("") }} maxLength={60} autoComplete="off" enterKeyHint="done" />
        </Suggest>
      </div>

      <div className="field">
        <span className="label">
          분류
          {autoCat && category && <span className="auto-tag">메모 보고 자동으로 골랐어요</span>}
        </span>
        <RadioGroup className="chips" aria-label="분류">
          {categories.map((c, i) => (
            <button
              key={c.id}
              type="button"
              className="chip"
              role="radio"
              aria-checked={category === c.id}
              tabIndex={radioTab(category === c.id, i, categories.some((x) => x.id === category))}
              onClick={() => {
                setCategory(category === c.id ? null : c.id);
                setAutoCat(false);
                setTouched((t) => ({ ...t, category: true }));
              }}
              style={{ paddingLeft: 6 }}
            >
              <CategoryIcon visual={categoryVisual(c.name)} size="sm" />
              {c.name}
            </button>
          ))}
        </RadioGroup>
      </div>

      <div className="field">
        <span className="label">결제수단</span>
        <Segmented
          label="결제수단"
          value={payKind}
          onChange={changeKind}
          options={[
            { value: "card", label: "카드" },
            { value: "cash", label: "현금" },
            { value: "transfer", label: "계좌이체" },
          ]}
        />
        {accountOptions.length > 0 && (
          <RadioGroup className="chips" aria-label={payKind === "card" ? "카드" : "계좌"}>
            {accountOptions.map((o, i) => (
              <button key={o.value} type="button" className="chip" role="radio" aria-checked={(account ?? MINE) === o.value} tabIndex={radioTab((account ?? MINE) === o.value, i, accountOptions.some((x) => x.value === (account ?? MINE)))} onClick={() => changeAccount(o.value)}>
                {o.card && <MiniCard account={o.card} />}
                {o.label}
              </button>
            ))}
          </RadioGroup>
        )}
        {payKind === "card" && cards.length === 0 && <p className="help">설정에서 카드를 먼저 추가해 주세요.</p>}
      </div>

      {payKind === "card" && cards.length > 0 && (
        <div className="field">
          <span className="label">할부</span>
          <RadioGroup className="chips scroll" aria-label="할부 개월">
            {[...new Set([...INSTALLMENTS, months])].sort((a, b) => a - b).map((n) => (
              <button key={n} type="button" className="chip" role="radio" aria-checked={months === n} tabIndex={months === n ? 0 : -1} onClick={() => setMonths(n)}>
                {n === 1 ? "일시불" : `${n}개월`}
              </button>
            ))}
          </RadioGroup>
          {months > 1 && amount > 0 && (
            <p className="help">
              {installmentShare(amount, months, 1) === installmentShare(amount, months, 2)
                ? `매달 ${num(installmentShare(amount, months, 1))}원씩 ${months}개월`
                : `이번 달 ${num(installmentShare(amount, months, 1))}원, 다음 달부터 ${num(installmentShare(amount, months, 2))}원씩`}{" "}
              예산과 카드값에 나눠 들어가요
            </p>
          )}
        </div>
      )}

      <div className="field">
        <span className="label">
          누구 돈인가요
          {autoOwner && owner === "joint" && ownerAcc && <span className="auto-tag">{rase(ownerAcc.name)} 공동으로 골랐어요</span>}
        </span>
        <Segmented
          label="누구 돈인가요"
          value={owner}
          onChange={changeOwner}
          options={[
            { value: me, label: `내 용돈` },
            { value: "joint", label: "공동 생활비" },
            { value: me === "a" ? "b" : "a", label: `${nameOf(s, me === "a" ? "b" : "a")} 용돈` },
          ]}
        />
        {preview && <p className="help">기록하면 {preview}</p>}
      </div>

      <div className="field">
        <span className="label">날짜</span>
        <div className="chips">
          {(
            [
              ["today", "오늘", today],
              ["yesterday", "어제", shiftDay(today, -1)],
              ["2days", "그제", shiftDay(today, -2)],
            ] as const
          ).map(([k, label, d]) => (
            <button key={k} type="button" className="chip" aria-pressed={dateChoice === k} onClick={() => setDate(d)}>
              {label}
            </button>
          ))}
          <DateField className="input" style={{ width: 168, height: 38 }} aria-label="날짜 직접 선택" value={date} max={shiftDay(today, 60)} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </div>
      </div>
      {owner === "joint" && (reserveEvents.length > 0 || linkedEventId !== null) && (
        <div className="field">
          <Label htmlFor="sp-event">일정 예약 연결</Label>
          <select id="sp-event" className="input" value={linkedEventId ?? ""} onChange={(e) => setEventId(e.target.value || null)}>
            <option value="">연결 안 함</option>
            {linkedEventId && !eventAvailable && <option value={linkedEventId}>현재 적용되는 예약 없음</option>}
            {reserveEvents.map((event) => (
              <option key={event.id} value={event.id}>{shortDate(event.start_date)} · {event.title}</option>
            ))}
          </select>
        </div>
      )}
    </Sheet>
  );
}

/** 카드 알림 자동 기록에서 확인할 것 — 고쳐서 저장하면 표시가 사라진다 */
function reviewText(review: NonNullable<Spending["review"]>): string {
  if (review.includes("canceled")) return "승인 취소 알림이 왔어요. 취소된 결제면 삭제해 주세요.";
  if (review.includes("duplicate")) return "같은 결제가 두 번 기록됐을 수 있어요. 겹치면 하나를 삭제해 주세요.";
  return `카드 알림으로 기록했어요. 확인할 것: ${review.map((f) => REVIEW_LABEL[f]).join(" · ")}. 고쳐서 저장하면 표시가 사라져요.`;
}

/** 그 지출이 빠진 예산의 남은 금액 */
function remainingText(data: Data, row: Spending): string {
  const r = remainOf(data, row);
  if (row.owner === "joint") return r.after >= 0 ? `생활비 ${num(r.after)}원 남아요` : `생활비가 ${num(-r.after)}원 넘어요`;
  if (r.budget === 0) return `${r.who}으로 들어가요`;
  return r.after >= 0 ? `${r.who} ${num(r.after)}원 남아요` : `${r.who}이 ${num(-r.after)}원 넘어요`;
}
