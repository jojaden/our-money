"use client";

import { Label } from "./ds/Label";
import { Input } from "./ds/Input";
import { DateField } from "./ds/DateField";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { Icon } from "./ds/Icon";
import type { Account, Group, Method, Month, MonthItem, Owner, Person, PlanItem } from "@/lib/types";
import { GROUP_LABEL, METHOD_LABEL } from "@/lib/types";
import { blankMonth, useData } from "@/lib/store";
import { deleteOp, upsertOp, type Op } from "@/lib/repo";
import { addMonths, monthRow, nameOf, other, partnerOf, paydayDate, ratioA, sourceFor, split as splitBy } from "@/lib/calc";
import { iga, monthDay, monthLabel, num, ymd } from "@/lib/format";
import { draftOf, driftsOf, flowRows, fundFields, leftOf, onlyThisMonth } from "@/lib/plan";
import { logoOf } from "@/lib/institutions";
import { itemNames, itemNotes, suggest } from "@/lib/suggest";
import { Suggest } from "./Suggest";
import { AddPass } from "./AddPass";
import { PayeePicker } from "./PayeePicker";
import { useBackToClose } from "./ds/Layer";
import { Sheet } from "./ds/Sheet";
import { Segmented } from "./ds/Segmented";
import { Switch } from "./ds/Switch";
import { RadioGroup } from "./ds/RadioGroup";
import { AmountInput } from "./ds/AmountInput";
import { amountError as rangeError, MAX_AMOUNT, MAX_GOAL } from "./ds/logic";
import { StepTrack } from "./StepTrack";
import { Button } from "./ds/Button";
import { InstitutionLogo } from "./ds/InstitutionLogo";
import { PersonMark } from "./ds/PersonMark";
import { Disclosure } from "./ds/Disclosure";
import { Flow, Left, Pair } from "./plan/parts";
import { Money } from "./ui";

function newId(prefix: string) {
  return `${prefix}-${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Date.now().toString(36)}`;
}

/** 돈이 나가는 곳: 카드(카드 자동결제)거나 통장(자동이체·직접 이체·현금) */
export interface Source {
  method: Method;
  card_id: string | null;
  account_id: string | null;
}
/** 고칠 때 아래로 펼쳐 둔 줄 */
type OpenRow = "source" | "src-a" | "src-b" | "apply" | "repay" | "more" | null;
/** 나눠 낼 때 한 사람 몫 */
type Part = Source & { amount: number };

export const sourceOf = (i: Pick<MonthItem, "method" | "card_id" | "account_id"> | undefined, method: Method): Source => ({
  method: i?.method ?? method,
  card_id: i?.card_id ?? null,
  account_id: i?.account_id ?? null,
});
/** 저장할 칸: 카드면 계좌를 비우고, 통장이면 카드를 비운다 */
export const sourceFields = (x: Source) => ({ method: x.method, card_id: x.method === "card_auto" ? x.card_id : null, account_id: x.method === "card_auto" ? null : x.account_id });
/** 카드 자동결제는 카드를 골라야 한다 (통장은 비워 둘 수 있다 — 체크에 "계좌 미지정"으로 남는다) */
const sourceOk = (x: Source) => x.method !== "card_auto" || Boolean(x.card_id);
const BANK_METHODS: Method[] = ["account_auto", "manual", "cash"];

/**
 * 나가는 곳 고르기 — 지갑의 카드·통장을 로고와 함께 한 줄 목록으로. 카드를 고르면 카드 자동결제,
 * 통장을 고르면 아래에서 자동이체·직접 이체·현금을 고른다. 끝의 "카드·통장 넣기"는 지갑에 넣는 시트를 위에 연다.
 */
export function SourcePicker({
  id,
  label,
  value,
  onChange,
  accounts,
  person,
  saving,
  onAdd,
}: {
  id: string;
  label: string;
  value: Source;
  onChange: (v: Source) => void;
  accounts: Account[];
  /** 이 사람 것과 공동 것을 앞에 */
  person: Owner;
  saving: boolean;
  onAdd: () => void;
}) {
  const [more, setMore] = useState(false);
  const { data } = useData();
  const picked = value.method === "card_auto" ? value.card_id : value.account_id;
  // 이 사람 것·공동 것을 먼저 보이고, 다른 사람 것은 "다른 N개"를 눌러야 (골라 둔 것은 늘 보인다)
  const rank = (a: Account) => (a.owner === person ? 0 : a.owner === "joint" ? 1 : 2);
  const sorted = [...accounts].sort((x, y) => rank(x) - rank(y) || x.sort - y.sort);
  const near = (a: Account) => rank(a) < 2 || a.id === picked;
  const hidden = sorted.filter((a) => !near(a)).length;
  const list = more ? sorted : sorted.filter(near);
  const pick = (a: Account) =>
    onChange(
      a.kind === "card"
        ? { method: "card_auto", card_id: a.id, account_id: null }
        : { method: value.method === "card_auto" ? "account_auto" : value.method, card_id: null, account_id: a.id },
    );
  const pickedAcc = accounts.find((a) => a.id === picked);
  // 모름: 고른 것을 푼다 (카드 자동결제였으면 카드 없이는 안 되니 자동이체로). 체크에는 '계좌 미지정' 이체로 남는다
  const unpick = () => onChange({ method: value.method === "card_auto" ? "account_auto" : value.method, card_id: null, account_id: null });
  return (
    <div className="field">
      <span className="label" id={id}>
        {label}
      </span>
      <RadioGroup className="chips src-chips" aria-labelledby={id}>
        {/* 처음 고른 뒤 다시 모르겠을 때 풀 수 있게 (라디오는 다시 눌러도 풀리지 않는다) */}
        <button type="button" role="radio" aria-checked={!pickedAcc} tabIndex={!pickedAcc ? 0 : -1} className="chip" onClick={unpick}>
          모름
        </button>
        {list.map((a) => {
          const logo = logoOf(a.institution);
          return (
            <button key={a.id} type="button" role="radio" aria-checked={picked === a.id} tabIndex={pickedAcc?.id === a.id ? 0 : -1} className="chip" onClick={() => pick(a)}>
              {logo && <InstitutionLogo name={a.institution} size={18} />}
              {a.name}
              <span className="src-owner">
                <PersonMark owner={a.owner} size={16} />
                {nameOf(data.settings, a.owner)}
              </span>
            </button>
          );
        })}
        {hidden > 0 && !more && (
          <button type="button" className="chip src-more" onClick={() => setMore(true)}>
            다른 {hidden}개
            <Icon icon={ChevronDown} />
          </button>
        )}
        <button type="button" className="chip src-add" onClick={onAdd}>
          <Icon icon={Plus} />
          카드·통장 넣기
        </button>
      </RadioGroup>
      {value.method !== "card_auto" && (
        <div className="src-method">
          <Segmented label={`${label} 방식`} value={value.method} onChange={(m) => onChange({ ...value, method: m })} options={BANK_METHODS.map((m) => ({ value: m, label: METHOD_LABEL[m] }))} />
        </div>
      )}
      <p className="help">
        {value.method === "card_auto"
          ? pickedAcc
            ? "카드값이 빠져나가는 결제 계좌로 돈을 옮기도록 체크에 넣어요."
            : "카드를 골라 주세요."
          : saving
            ? "내 월급통장에서 여기로 옮겨요. 월급통장이 아닌 계좌면 체크의 ‘옮길 돈’에 올라가요."
            : pickedAcc
              ? "월급통장이 아닌 계좌면 이번 달 ‘옮길 돈’에 올라가요."
              : "고르지 않으면 체크에 ‘계좌 미지정’으로 남고, 체크에서 바로 정할 수 있어요."}
      </p>
    </div>
  );
}

export function ItemSheet({
  open,
  onOpenChange,
  item,
  group: initialGroup,
  payer: initialPayer,
  focus,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  item?: MonthItem;
  group?: Group;
  /** 새로 넣을 때 누구 것으로 시작할지 */
  payer?: Owner;
  /** 고칠 때 처음부터 펼쳐 둘 줄 (통장이 없다는 알림에서 온 경우) */
  focus?: "source";
}) {
  const { data, month, today, batch, toast } = useData();
  const s = data.settings;
  const plan = item?.plan_item_id ? data.plan_items.find((p) => p.id === item.plan_item_id) : undefined;
  // 나눠 낸 공동 항목이면 두 사람 몫 (같은 달에서 같은 pair_id)
  const partner = item ? partnerOf(data.month_items.filter((i) => i.month === item.month), item) : undefined;
  const paired = Boolean(item?.pair_id && partner);
  const [ia, ib] = paired ? (item!.payer === "a" ? [item, partner] : [partner, item]) : [undefined, undefined];
  const wallet = useMemo(() => data.accounts.filter((a) => !a.archived), [data.accounts]);
  // 플랜 화면과 같은 달 값 (아직 시작하지 않은 달은 빈 플랜의 월급)
  const monthNow = monthRow(data, month) ?? blankMonth(data, month);
  // 이 항목(나눠 낸 상대 몫 포함)을 뺀 이번 달 항목 — 적는 중인 값을 더해 비율을 미리 본다
  const others = data.month_items.filter((i) => i.month === month && !i.skipped && i.id !== item?.id && i.id !== partner?.id);

  const [name, setName] = useState("");
  const [group, setGroup] = useState<Group>("fixed");
  const [amountValue, setAmount] = useState<number | null>(null);
  const amount = amountValue ?? 0;
  const [payer, setPayer] = useState<Owner>("joint");
  // 누구 월급에서 낼지 (funded_by, migrations/025): 비우면 공동은 비율대로, 개인은 그 사람. 나눠 낸 항목은 두 사람 몫이 따로라 쓰지 않는다
  const [fundedBy, setFundedBy] = useState<Person | null>(null);
  // 대신 낸 돈을 돌려받는 달 (repay_in, migrations/030): 0 같은 달, 1 다음 달, null 그냥 내주기
  const [repay, setRepay] = useState<0 | 1 | null>(null);
  const [source, setSource] = useState<Source>({ method: "account_auto", card_id: null, account_id: null });
  // 비율로 나누는 공동 항목에서 B 몫이 나가는 곳 (migrations/027). null 이면 A 몫과 같은 곳 — B 칸을 건드리기 전까지 A 몫을 따라간다
  const [sourceB, setSourceB] = useState<Source | null>(null);
  const [split, setSplit] = useState(false);
  const [parts, setParts] = useState<Record<Person, Part>>({ a: { method: "account_auto", card_id: null, account_id: null, amount: 0 }, b: { method: "account_auto", card_id: null, account_id: null, amount: 0 } });
  // 합계를 직접 적었는지: 적었으면 한 사람 몫을 바꿀 때 나머지가 상대 몫, 아니면(몫부터 적으면) 합계가 두 몫의 합
  const [totalLed, setTotalLed] = useState(false);
  const [dueDay, setDueDay] = useState<number | null>(null);
  // 받는 곳: 내 통장(toAcc) 또는 글(toName) — 하나를 고르면 다른 하나는 비운다
  const [toAcc, setToAcc] = useState<string | null>(null);
  const [toName, setToName] = useState("");
  const [note, setNote] = useState("");
  const [goal, setGoal] = useState<number | null>(null);
  const [goalStart, setGoalStart] = useState<number | null>(null);
  const [forward, setForward] = useState(true);
  // 기간: 시작·끝 달 (YYYY-MM, 비우면 제한 없음)
  const [ranged, setRanged] = useState(false);
  const [startM, setStartM] = useState("");
  const [endM, setEndM] = useState("");
  // 나가는 곳 목록의 "카드·통장 넣기": 어느 칸(한 곳·사람 몫)에서 열었는지 — 넣고 나면 그 칸에 골라 둔다
  const [adding, setAdding] = useState(false);
  // 받는 곳 고르기 화면
  const [payeeOpen, setPayeeOpen] = useState(false);
  const [addTarget, setAddTarget] = useState<"one" | "second" | Person>("one");
  // 저장을 눌러 봤는지 — 그 뒤로 틀린 칸 아래에 이유를 보여 준다 (저장 버튼은 끄지 않는다)
  const [tried, setTried] = useState(false);
  // 새로 넣을 때는 한 화면에 한 가지씩 세 단계 (지갑 AddPass 와 같은 "1 thing for 1 page"):
  // 1 이름·누구 것 → 2 금액·날짜 → 3 나가는 곳(+ 접힌 '더 정하기'). 고칠 때는 지금처럼 한 화면
  const stepped = !item;
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [more, setMore] = useState(false);
  const [openRow, setOpenRow] = useState<OpenRow>(null);
  const toggleRow = (row: OpenRow) => setOpenRow((v) => (v === row ? null : row));

  // 열 때만 채운다 — 그리는 도중에 바꿔, 위에 겹친 지갑 시트에서 카드를 넣어 data 가 바뀌어도 적던 내용이 그대로 남는다
  const [wasOpen, setWasOpen] = useState(false);
  const [initial, setInitial] = useState<string | null>(null);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      const g = item?.group ?? initialGroup ?? "fixed";
      const dm: Method = g === "living" || g === "allowance" ? "manual" : "account_auto";
      setName(item?.name ?? "");
      setGroup(g);
      setAmount(paired ? ia!.amount + ib!.amount : item?.amount ?? null);
      setTotalLed(Boolean(item));
      setPayer(paired ? "joint" : item?.payer ?? initialPayer ?? "joint");
      setFundedBy(paired ? null : item?.funded_by ?? null);
      setRepay(paired ? null : item?.repay_in ?? null);
      setSource(sourceOf(paired ? ia : item, dm));
      setSourceB(!paired && item?.method_b ? sourceFor(item, "b") : null);
      setSplit(paired);
      setParts({
        a: { ...sourceOf(ia ?? item, dm), amount: ia?.amount ?? 0 },
        b: { ...sourceOf(ib ?? item, dm), amount: ib?.amount ?? 0 },
      });
      setDueDay(item?.due_day ?? null);
      setToAcc(item?.to_account_id ?? null);
      setToName(item?.to_name ?? "");
      setNote(item?.note ?? "");
      setGoal(plan?.goal_amount ?? null);
      setGoalStart(plan?.goal_start ?? null);
      // 이미 이번 달만 다른 항목이면 이번 달만 고치는 것으로 시작한다 — 무심코 저장해도 다음 달부터 바뀌지 않게
      setForward(!item || !onlyThisMonth(data, paired ? [ia!, ib!] : [item]));
      setRanged(Boolean(plan?.start_month || plan?.end_month));
      setStartM(plan?.start_month ?? month);
      setEndM(plan?.end_month ?? "");
      setAdding(false);
      setPayeeOpen(false);
      setTried(false);
      setStep(1);
      setMore(false);
      setOpenRow(focus === "source" && paired ? "src-a" : focus ?? null);
      setInitial(null);
    }
  }
  // 적던 내용이 있는지: 연 순간의 값과 비교 (다시 불러오기로 바뀌지 않게 채운 바로 다음 그리기에서 한 번 찍어 둔다)
  const form = JSON.stringify([name, group, amount, payer, fundedBy, repay, source, sourceB, split, parts, dueDay, toAcc, toName, note, goal, goalStart, forward, ranged, startM, endM]);
  if (open && wasOpen && initial === null) setInitial(form);
  const dirty = initial !== null && form !== initial;

  // 단계마다 뒤로 가기 기록 한 칸 — 뒤로 가기는 한 단계씩 돌아간다
  useBackToClose(open && stepped && step >= 2, (v) => !v && setStep(1));
  useBackToClose(open && stepped && step === 3, (v) => !v && setStep(2));
  // 두 단계 전으로는 한 칸씩 차례로 뺀다. go(-2) 한 번이면 두 처리기가 같은 popstate 를 받는데,
  // 앞 처리기가 단계를 바꿔 다시 그리는 사이 뒤 처리기의 기록이 '닫힘'으로 보여 back() 이 한 번 더 불려 시트까지 닫혔다
  const goBackTo = (n: 1 | 2) => {
    if (step <= n) return;
    if (step - n === 2) window.addEventListener("popstate", () => setTimeout(() => window.history.back()), { once: true });
    window.history.back();
  };
  // 앞으로 넘어가면 그 단계의 첫 칸으로 초점 (키보드가 떠 있으면 이어 적게). 돌아올 때는 옮기지 않는다
  const advanced = useRef(false);
  useEffect(() => {
    if (!advanced.current) return;
    advanced.current = false;
    if (step === 2) document.getElementById("it-amount")?.focus({ preventScroll: true });
  }, [step]);

  const splitOn = payer === "joint" && split;
  // 비율로 나누는 공동 항목: 사람마다 나가는 곳을 따로 고른다 (용돈은 그 사람 몫이라 묻지 않는다)
  const perPerson = payer === "joint" && !splitOn && fundedBy === null && group !== "allowance";
  const sourceOfB = sourceB ?? source;
  // 받는 곳은 고정비가 통장에서 나갈 때만 (카드 자동결제는 카드사로 나간다. 생활비·용돈·저축은 나가는 통장이 곧 도착 계좌).
  // 나눠 내면 한 사람이라도 통장이면
  const payeeOn = group === "fixed" && (splitOn ? parts.a.method !== "card_auto" || parts.b.method !== "card_auto" : perPerson ? source.method !== "card_auto" || sourceOfB.method !== "card_auto" : source.method !== "card_auto");
  const toggleSplit = (on: boolean) => {
    setSplit(on);
    if (on) {
      // 처음 켜면 지금 분담 비율로 나누고, 나가는 곳은 지금 고른 곳으로 시작한다
      const [a, b] = [splitBy(amount, rA).a, splitBy(amount, rA).b];
      setParts({ a: { ...source, amount: a }, b: { ...sourceOfB, amount: b } });
    } else {
      const [pa, pb] = [sourceFields(parts.a), sourceFields(parts.b)];
      setSource(pa);
      setSourceB(JSON.stringify(pa) === JSON.stringify(pb) ? null : pb);
    }
  };
  // 합계를 먼저 적었으면 한 사람 몫을 바꿀 때 나머지가 상대 몫(예: 70만 중 현빈 40만 → 예진 30만).
  // 몫부터 적거나 합계를 넘기면 합계가 두 몫의 합이 된다(현빈 40만, 예진 30만 → 70만)
  const setShare = (p: Person, v: number) => {
    const o: Person = p === "a" ? "b" : "a";
    if (totalLed && v <= amount) {
      setParts((x) => ({ ...x, [p]: { ...x[p], amount: v }, [o]: { ...x[o], amount: amount - v } }));
    } else {
      setParts((x) => ({ ...x, [p]: { ...x[p], amount: v } }));
      setAmount(v + parts[o].amount);
      setTotalLed(false);
    }
  };
  // 합계를 바꾸면 a 몫은 (합계 안에서) 그대로, 나머지가 b 몫 — 나눠 내기가 꺼져 있어도 맞춰 둔다(다시 켜거나 공동으로 돌아올 때 어긋나지 않게)
  const setTotal = (value: number | null) => {
    setAmount(value);
    const v = Math.max(value ?? 0, 0);
    setTotalLed(v > 0);
    setParts((x) => ({ a: { ...x.a, amount: Math.min(x.a.amount, v) }, b: { ...x.b, amount: v - Math.min(x.a.amount, v) } }));
  };
  const setPartSource = (p: Person, v: Source) => setParts((x) => ({ ...x, [p]: { ...x[p], ...v } }));

  // 이번 달에 이미 있는 항목은 이번 달이 기간 안이어야 한다. 새 항목은 나중 달부터 시작할 수 있다
  const periodOn = forward && ranged;
  const later = periodOn && !item && Boolean(startM) && startM > month;
  const startBad = Boolean(item && startM && startM > month);
  const periodError = !periodOn
    ? null
    : startBad
      ? `이번 달 항목이라 시작 달은 ${monthLabel(month)}이나 그 전이어야 해요`
      : endM && endM < (startM && startM > month ? startM : month)
        ? "끝 달은 시작 달과 이번 달보다 앞일 수 없어요"
        : null;
  // 이번 달만 바꿀 때 나눠 내기를 켜거나 끄면(공동 → 한 사람으로 바꿔도) 다음 달에 한 사람 몫만 넘어간다
  const splitError = item && !forward && splitOn !== paired ? `직접 나누기를 켜고 끄는 건 적용이 ‘${monthLabel(month)}부터 매달’일 때만 돼요` : null;
  // 칸마다 틀린 이유 (저장을 눌러 본 뒤에만 보인다)
  const nameError = name.trim().length === 0 ? "이름을 적어 주세요" : null;
  const amountError = rangeError(amountValue, splitOn ? MAX_AMOUNT * 2 : MAX_AMOUNT, 1) ?? (amountValue === null ? "매달 금액을 적어 주세요." : null);
  const goalError = group === "saving" && forward ? rangeError(goal, MAX_GOAL) : null;
  const goalStartError = group === "saving" && forward ? rangeError(goalStart, MAX_GOAL) : null;
  const shareErrors = { a: rangeError(parts.a.amount, MAX_AMOUNT, 1), b: rangeError(parts.b.amount, MAX_AMOUNT, 1) };
  const partsError = splitOn && amount > 0
    ? shareErrors.a ?? shareErrors.b ?? (parts.a.amount + parts.b.amount === amount ? null : `두 사람 몫을 더하면 매달 금액 ${num(amount)}원이 되게 해 주세요.`)
    : null;
  const sourceError = (x: Source) => (sourceOk(x) ? null : "카드를 골라 주세요");
  const sourceIssue = splitOn
    ? (["a", "b"] as const).find((p) => sourceError(parts[p]))
    : sourceError(source) ? (perPerson ? "a" : "one") : perPerson && sourceError(sourceOfB) ? "b" : null;
  const firstError = nameError ? "it-name"
    : amountError ? "it-amount"
    : partsError ? (shareErrors.a || !shareErrors.b ? "it-amt-a" : "it-amt-b")
    : sourceIssue ? `it-source-error-${sourceIssue}`
    : goalError ? "it-goal"
    : goalStartError ? "it-goal-start"
    : splitError ? "it-split-error"
    : periodError ? (startBad ? "it-start" : "it-end")
    : null;
  const shown = (e: string | null) => (tried ? e : null);
  const sheetBody = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const focusError = () => {
    if (!pendingFocus.current) return;
    const el = document.getElementById(pendingFocus.current);
    if (!el || !sheetBody.current?.contains(el)) return;
    pendingFocus.current = null;
    el.scrollIntoView({ block: "center" });
    el.focus({ preventScroll: true });
  };
  // 단계 뒤로가기는 popstate 뒤에 반영된다. 오류 칸이 다시 그려졌을 때 초점을 옮긴다.
  useLayoutEffect(focusError);

  const save = async () => {
    if (firstError) {
      pendingFocus.current = firstError;
      setTried(true);
      if (stepped && nameError) goBackTo(1);
      else if (stepped && amountError) goBackTo(2);
      else if (stepped && (periodError || splitError)) setMore(true);
      else if (!stepped && sourceIssue) setOpenRow(splitOn ? (sourceIssue === "a" ? "src-a" : "src-b") : "source");
      else if (!stepped && !amountError && !partsError && !splitError) setOpenRow("more");
      requestAnimationFrame(focusError);
      return;
    }
    const { planRows, monthRows, dropped, months } = build(newId);
    const ops: Op[] = [];
    if (planRows.length) ops.push(upsertOp("plan_items", planRows));
    // 나중 달부터 시작하는 새 항목은 이번 달에는 넣지 않는다
    if (!later) {
      // 빈 플랜(아직 시작하지 않은 달)에 처음 넣는 항목이면 그 달도 같이 만든다
      if (months.length) ops.push(upsertOp("months", months, { ignoreDuplicates: true }));
      ops.push(upsertOp("month_items", monthRows));
      if (dropped) ops.push(deleteOp("month_items", [dropped.id]));
    }
    onOpenChange(false);
    if (!(await batch(ops))) return;
    toast(later ? `저장했어요 · ${monthLabel(startM)}부터 들어가요` : forward ? "저장했어요 · 다음 달부터도 적용" : item?.plan_item_id ? `${monthLabel(month)}만 바꿨어요 · 다음 달에는 원래대로 돌아가요` : `${monthLabel(month)}에만 넣었어요`);
  };

  /** 적은 값으로 저장할 줄을 만든다 — 저장과 미리보기(이렇게 옮겨요, 남는 돈)가 같은 줄을 쓴다. 미리보기는 임시 id 로 */
  function build(idOf: (prefix: string, n: number) => string) {
    // 받는 곳은 두 사람 몫 줄에 똑같이 (받는 곳은 하나)
    const common = { group, name: name.trim(), due_day: dueDay, note: note.trim(), to_account_id: payeeOn ? toAcc : null, to_name: payeeOn && !toAcc ? toName.trim() : "" };
    const pairId = splitOn ? (paired ? item!.pair_id! : idOf("pair", 0)) : null;
    // 누가 낼지: 주인이 그대로 내면 비운다. 나눠 내면 둘 다 비운다
    const fund: Person | null = splitOn || fundedBy === payer ? null : fundedBy;
    // 저장할 줄: 나눠 내면 두 사람 몫 두 줄, 아니면 한 줄. 나눠 내기를 끄면 a 몫 줄을 공동 항목으로 되돌리고 b 몫 줄은 뺀다
    const lines: { prev?: MonthItem; payer: Owner; amount: number; src: Source }[] = splitOn
      ? [
          { prev: paired ? ia : item, payer: "a", amount: parts.a.amount, src: parts.a },
          { prev: ib, payer: "b", amount: parts.b.amount, src: parts.b },
        ]
      : [{ prev: paired ? ia : item, payer, amount, src: source }];
    const dropped = !splitOn && paired ? ib : undefined;
    // B 몫을 A 몫과 다른 곳으로 정했을 때만 따로 저장한다. 아니면 비운다(027 전 DB 의 줄에는 칸이 없어 보내지 않는다)
    const second = perPerson && sourceB && JSON.stringify(sourceFields(sourceB)) !== JSON.stringify(sourceFields(source)) ? sourceFields(sourceB) : null;
    const secondFields = (prev?: Pick<MonthItem, "method_b">) =>
      second ? { method_b: second.method, card_id_b: second.card_id, account_id_b: second.account_id } : prev && prev.method_b !== undefined ? { method_b: null, card_id_b: null, account_id_b: null } : {};

    const planRows: PlanItem[] = [];
    const monthRows: MonthItem[] = [];
    let nextPlanSort = Math.max(0, ...data.plan_items.map((p) => p.sort)) + 1;
    const monthSort = item?.sort ?? Math.max(0, ...data.month_items.filter((i) => i.month === month).map((i) => i.sort)) + 1;
    for (const [n, line] of lines.entries()) {
      const prevPlan = line.prev?.plan_item_id ? data.plan_items.find((p) => p.id === line.prev!.plan_item_id) : undefined;
      const fields = { ...common, amount: line.amount, payer: line.payer, ...sourceFields(line.src), pair_id: pairId };
      let planId = line.prev?.plan_item_id ?? null;
      if (forward) {
        planId = planId ?? idOf("pi", n);
        const base: PlanItem = prevPlan ?? { id: planId, ...fields, sort: nextPlanSort++, active: true, goal_amount: null, goal_start: null };
        planRows.push({
          ...base,
          ...fields,
          active: true,
          goal_amount: group === "saving" && (goal ?? 0) > 0 ? goal : null,
          goal_start: group === "saving" && (goal ?? 0) > 0 ? goalStart ?? 0 : null,
          start_month: periodOn && startM ? startM : null,
          end_month: periodOn && endM ? endM : null,
          ...fundFields(base, line.payer, fund, repay),
          ...secondFields(prevPlan),
        });
      }
      const prev = line.prev;
      monthRows.push({
        id: prev?.id ?? (planId ? `${month}:${planId}` : `${month}:${idOf("one", n)}`),
        month,
        plan_item_id: planId,
        // 두 사람 몫은 같은 자리에 (화면에서 한 줄로 묶인다)
        sort: prev?.sort ?? monthSort,
        paid: prev?.paid ?? false,
        paid_at: prev?.paid_at ?? null,
        paid_by: prev?.paid_by ?? null,
        paid_amount: prev?.paid_amount ?? null,
        ...fundFields(prev, line.payer, fund, repay),
        ...secondFields(prev),
        // 쉬던 항목을 저장하면 다시 넣는다
        ...(prev?.skipped ? { skipped: false } : {}),
        ...fields,
        rev: prev?.rev,
      });
    }
    if (dropped && forward) {
      const dp = dropped.plan_item_id ? data.plan_items.find((p) => p.id === dropped.plan_item_id) : undefined;
      if (dp) planRows.push({ ...dp, active: false });
    }
    return { planRows, monthRows, dropped, months: monthRow(data, month) ? [] : [blankMonth(data, month)] };
  }

  // 빼기: 나눠 낸 항목은 두 사람 몫을 함께 뺀다. "다음 달부터도 적용"이 켜져 있고 플랜 항목이 있으면 다음 달부터도 끈다.
  // 반복 항목을 이번 달만 빼면 줄은 남기고 쉰다 — 지우면 다음 달에 돌아올 근거가 없다 (migrations/030)
  const delRows = item ? (paired ? [ia!, ib!] : [item]) : [];
  const delPlans = delRows.flatMap((r) => {
    const p = r.plan_item_id ? data.plan_items.find((x) => x.id === r.plan_item_id) : undefined;
    return p ? [p] : [];
  });
  const delForward = forward && delPlans.length > 0;
  const del = async () => {
    if (!item) return;
    const rows = delRows;
    const plans = delPlans;
    onOpenChange(false);
    // 이번 달에서 빼기와 다음 달부터 끄기를 한 트랜잭션으로
    const off = delForward;
    if (!off && plans.length > 0) {
      if (!(await batch([upsertOp("month_items", rows.map((r) => ({ ...r, skipped: true })))]))) return;
      toast(`${monthLabel(month)}만 쉬어요 · 다음 달에는 다시 들어가요`, () => void batch([upsertOp("month_items", rows.map((r) => ({ ...r, skipped: false })))]));
      return;
    }
    if (!(await batch([deleteOp("month_items", rows.map((r) => r.id)), ...(off ? [upsertOp("plan_items", plans.map((p) => ({ ...p, active: false })))] : [])]))) return;
    toast(off ? "이번 달과 다음 달부터 뺐어요" : "이번 달에서 뺐어요", () => {
      void batch([...(plans.length ? [upsertOp("plan_items", plans)] : []), upsertOp("month_items", rows)]);
    });
  };

  const people: { value: Owner; label: string }[] = [
    { value: "joint", label: "공동" },
    { value: "a", label: nameOf(s, "a") },
    { value: "b", label: nameOf(s, "b") },
  ];
  const sourceLabel = group === "saving" ? "어디에 모아요" : "어디서 나가요";
  // 받는 곳으로 고를 수 있는 내 통장: 나가는 통장은 뺀다
  const fromIds = new Set((splitOn ? [parts.a.account_id, parts.b.account_id] : perPerson ? [source.account_id, sourceOfB.account_id] : [source.account_id]).filter(Boolean));
  const openAdd = (target: "one" | "second" | Person) => {
    setAddTarget(target);
    setAdding(true);
  };
  // 방금 넣은 카드·통장을 연 칸에 골라 둔다
  const added = (a: Account) => {
    const v: Source = a.kind === "card" ? { method: "card_auto", card_id: a.id, account_id: null } : { method: group === "living" || group === "allowance" ? "manual" : "account_auto", card_id: null, account_id: a.id };
    if (addTarget === "one") setSource(v);
    else if (addTarget === "second") setSourceB(v);
    else setPartSource(addTarget, v);
  };
  // 분담 비율: 남는 돈 비율이면 개인 고정비·저축에 따라 바뀌니 적는 중인 값으로 계산한다
  const draft = { group, payer: splitOn ? ("joint" as Owner) : payer, amount, pair_id: null, funded_by: splitOn || fundedBy === payer ? null : fundedBy };
  // 나중 달부터 시작하는 새 항목은 이번 달에 들어가지 않으니 비율에도 넣지 않는다
  const rA = ratioA(s, monthNow, later ? others : [...others, draft]);
  const rBefore = ratioA(s, monthNow, item ? data.month_items.filter((i) => i.month === month && !i.skipped) : others);
  const pctA = Math.round(rA * 100);
  const pctBefore = Math.round(rBefore * 100);

  // 입력 추천. 이름은 새로 넣을 때만 — 이번 달에 있거나 켜져 있는 플랜 항목 이름은 빼고(같은 항목이 둘 생긴다: 끈 항목·이번 달만 넣었던 항목을 권한다),
  // 고르면 그 항목의 종류·금액·누구·나가는 곳·날짜·받는 곳·메모까지
  const nameIdeas = item
    ? []
    : suggest(itemNames(data), name, {
        keepExact: true,
        exclude: [...data.month_items.filter((i) => i.month === month).map((i) => i.name), ...data.plan_items.filter((p) => p.active).map((p) => p.name)],
      });
  // 단계로 넣을 때 추천은 고른 종류만 (다른 종류 항목을 골라 종류가 말없이 바뀌지 않게)
  const ideas = stepped ? nameIdeas.filter((x) => x.item.group === group) : nameIdeas;
  // 종류를 바꾸면, 아직 나가는 곳을 고르지 않았을 때 그 종류의 기본 방식으로 (생활비·용돈은 직접 이체, 나머지는 자동이체)
  const pickGroup = (g: Group) => {
    setGroup(g);
    if (!source.account_id && !source.card_id) setSource({ method: g === "living" || g === "allowance" ? "manual" : "account_auto", card_id: null, account_id: null });
  };
  const pickName = (x: MonthItem | PlanItem) => {
    const dm: Method = x.group === "living" || x.group === "allowance" ? "manual" : "account_auto";
    setName(x.name);
    setGroup(x.group);
    if (amount === 0) setTotal(x.amount);
    setPayer(x.payer);
    setSplit(false);
    setSource(sourceOf(x, dm));
    setSourceB(x.method_b ? sourceFor(x, "b") : null);
    setDueDay(x.due_day);
    setToAcc(x.to_account_id ?? null);
    setToName(x.to_name ?? "");
    if (!note.trim()) setNote(x.note);
    // 금액·날짜·나가는 곳까지 채웠으니 그 값을 보여 주는 마지막 단계로 (맨 위 요약 줄에서 바로 고친다)
    if (stepped && step === 1) {
      setTried(false);
      setStep(3);
    }
  };
  const noteIdeas = suggest(itemNotes(data), note);

  // 칸 조각 — 고칠 때는 예전 순서 그대로 한 화면, 새로 넣을 때는 단계마다 몇 개씩
  // 남는 돈 비율이면 개인 고정비·저축이 공동비 비율을 바꾼다 (금액이 있어야 하니 단계 입력에서는 금액 단계에)
  const residualHint = stepped && payer !== "joint" && s.split_mode === "residual" && (group === "fixed" || group === "saving") && pctA !== pctBefore && (
    <p className="help">
      {nameOf(s, payer)} 개인 몫이라 공동비 비율이 {pctBefore} : {100 - pctBefore} → {pctA} : {100 - pctA}로 바뀌어요.
    </p>
  );
  const typeField = (
    <div className="field">
      <span className="label">종류</span>
      <Segmented
        label="종류"
        value={group}
        onChange={pickGroup}
        options={(["fixed", "living", "allowance", "saving"] as Group[]).map((g) => ({ value: g, label: g === "living" ? "생활비" : GROUP_LABEL[g] }))}
      />
    </div>
  );
  const whoField = (
    <div className="field">
      <span className="label">누구 것인가요</span>
      <Segmented
        label="누구 것"
        value={payer}
        onChange={(v) => {
          setPayer(v);
          // 주인을 바꾸면 '누가 낼지'는 다시 기본으로 (주인이 그대로 내거나 공동이면 비율대로)
          setFundedBy(null);
          setRepay(null);
        }}
        options={people}
      />
    </div>
  );
  // 누가 낼지 — 공동은 [나눠서 | 현빈 | 예진], 개인은 [현빈 | 예진] (상대가 대신 내면 상대 월급에서 옮겨요). 용돈은 그 사람 몫이라 묻지 않는다
  const fundValue: Person | "ratio" = fundedBy ?? (payer === "joint" ? "ratio" : payer);
  const fundField = !splitOn && group !== "allowance" && (
    <div className="field">
      <span className="label">누가 낼까요</span>
      <Segmented<Person | "ratio">
        label="누가 낼지"
        value={fundValue}
        onChange={(v) => setFundedBy(v === "ratio" ? null : v)}
        options={[
          ...(payer === "joint" ? [{ value: "ratio" as const, label: "나눠서" }] : []),
          { value: "a", label: nameOf(s, "a") },
          { value: "b", label: nameOf(s, "b") },
        ]}
      />
      <p className="help">
        {payer === "joint" && fundedBy === null
          ? "정한 비율대로 두 사람이 나눠 내요."
          : payer !== "joint" && fundValue !== payer
            ? `${iga(nameOf(s, fundValue as Person))} ${nameOf(s, payer)} 월급통장으로 보내요 — 체크는 ${nameOf(s, fundValue as Person)}에게 올라가요. 아래 나가는 곳으로는 ${nameOf(s, payer)}이 옮겨요.`
            : `${iga(nameOf(s, fundValue as Person))} 월급통장에서 다 옮겨요.`}
      </p>
    </div>
  );
  const jointBlock = payer === "joint" && (
    <div className="field">
      {/* 새 공동 항목은 누구 것만 고른다 — 나누는 방법은 플랜의 비율에서. 이 항목만 금액을 직접 나누는 건 넣은 뒤 고칠 때 */}
      {!splitOn && !fundedBy && amount > 0 && (
        <p className="help">
          {s.split_mode === "residual" ? `남는 돈 비율(${pctA} : ${100 - pctA})` : "분담 비율"}대로 {nameOf(s, "a")} {num(splitBy(amount, rA).a)}원 · {nameOf(s, "b")} {num(splitBy(amount, rA).b)}원씩 각자 월급통장에서 옮겨요.
          {!item && " 나누는 방법은 플랜의 ‘같이 내는 돈’ 옆 비율을 눌러 바꿔요."}
        </p>
      )}
    </div>
  );
  const nameField = (
    <div className="field">
      <Label htmlFor="it-name">이름</Label>
      <Suggest items={ideas} onPick={(x) => pickName(x.item)} label="이름 추천">
        <Input
          id="it-name"
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="예: 월세, 실손보험, 적금"
          maxLength={30}
          autoComplete="off"
          aria-invalid={shown(nameError) ? true : undefined}
          aria-describedby={shown(nameError) ? "it-name-err" : undefined}
        />
      </Suggest>
      {shown(nameError) && (
        <p className="help error" id="it-name-err">
          {nameError}
        </p>
      )}
    </div>
  );
  const amountFields = (
    <div className="inline-fields field">
      <div className="field">
        <Label htmlFor="it-amount">{splitOn ? "매달 금액 (합계)" : "매달 금액"}</Label>
        <AmountInput id="it-amount" value={amountValue} onChange={setTotal} error={shown(amountError) ? "it-amount-err" : undefined} />
        {shown(amountError) && (
          <p className="help error" id="it-amount-err">
            {amountError}
          </p>
        )}
      </div>
      <div className="field" style={{ marginTop: 0 }}>
        <Label htmlFor="it-due">{group === "living" || group === "allowance" ? "이체일 (선택)" : "결제·이체일"}</Label>
        <select id="it-due" className="select" value={dueDay ?? ""} onChange={(e) => setDueDay(e.target.value ? Number(e.target.value) : null)}>
          <option value="">없음</option>
          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
            <option key={d} value={d}>
              매달 {d}일
            </option>
          ))}
        </select>
      </div>
    </div>
  );
  const sourceBlock = splitOn ? (
    (["a", "b"] as Person[]).map((p) => (
      <div className="split-part" key={p}>
        <div className="split-head">
          <PersonMark owner={p} size={24} />
          <Label htmlFor={`it-amt-${p}`}>{nameOf(s, p)} 몫</Label>
          <AmountInput id={`it-amt-${p}`} value={parts[p].amount} onChange={(v) => setShare(p, v ?? 0)} error={shown(partsError) && (!shareErrors.a && !shareErrors.b || shareErrors[p]) ? "it-parts-err" : undefined} />
        </div>
        {p === "b" && shown(partsError) && (
          <p className="help error" id="it-parts-err">
            {partsError}
          </p>
        )}
        <SourcePicker
          id={`it-src-${p}`}
          label={sourceLabel}
          value={parts[p]}
          onChange={(v) => setPartSource(p, v)}
          accounts={wallet}
          person={p}
          saving={group === "saving"}
          onAdd={() => openAdd(p)}
        />
        {shown(sourceError(parts[p])) && <p className="help error" tabIndex={-1} id={`it-source-error-${p}`}>{nameOf(s, p)} 몫: {sourceError(parts[p])}</p>}
      </div>
    ))
      ) : perPerson ? (
    // 비율로 나누는 공동 항목: 사람마다 나가는 곳을 고른다 (금액은 분담 비율이 정한다)
    (["a", "b"] as Person[]).map((p) => {
      const v = p === "a" ? source : sourceOfB;
      return (
        <div className="split-part" key={p}>
          <div className="split-head">
            <PersonMark owner={p} size={24} />
            <span className="split-name">{nameOf(s, p)} 몫</span>
            {amount > 0 && <span className="split-amt num">{num(splitBy(amount, rA)[p])}원</span>}
          </div>
          <SourcePicker
            id={`it-src-${p}`}
            label={sourceLabel}
            value={v}
            onChange={(x) => (p === "a" ? setSource(x) : setSourceB(x))}
            accounts={wallet}
            person={p}
            saving={group === "saving"}
            onAdd={() => openAdd(p === "a" ? "one" : "second")}
          />
          {shown(sourceError(v)) && <p className="help error" tabIndex={-1} id={`it-source-error-${p}`}>{nameOf(s, p)} 몫: {sourceError(v)}</p>}
        </div>
      );
    })
  ) : (
    <>
      <SourcePicker id="it-src" label={sourceLabel} value={source} onChange={setSource} accounts={wallet} person={payer} saving={group === "saving"} onAdd={() => openAdd("one")} />
      {shown(sourceError(source)) && <p className="help error" tabIndex={-1} id="it-source-error-one">{sourceError(source)}</p>}
    </>
  );
  // 받는 곳: 칸을 누르면 위에 고르기 화면(PayeePicker) — 내 카드·통장, 최근 적은 곳, 은행·증권을 고르고 계좌번호
  const payeeAcc = toAcc ? wallet.find((a) => a.id === toAcc) ?? data.accounts.find((a) => a.id === toAcc) : undefined;
  const payeeText = payeeAcc?.name ?? toName.trim();
  const payeeField = payeeOn && (
    <div className="field">
      <span className="label" id="it-to">
        어디로 보내요 (선택)
      </span>
      <div className="payee-row">
        <button type="button" className="input payee-btn" aria-labelledby="it-to" aria-describedby="it-to-v" onClick={() => setPayeeOpen(true)}>
          {payeeAcc && <InstitutionLogo name={payeeAcc.institution || payeeAcc.name} size={36} />}
          <span id="it-to-v" className={payeeText ? "" : "ph"}>
            {payeeText || "받는 곳·계좌번호 고르기"}
          </span>
        </button>
        {payeeText && (
          <Button
            variant="plain"
            size="sm"
            aria-label="받는 곳 지우기"
            onClick={() => {
              setToAcc(null);
              setToName("");
            }}
          >
            지우기
          </Button>
        )}
      </div>
      <p className="help">계좌번호를 적어 두면 체크에서 눌러 복사할 수 있어요.</p>
    </div>
  );
  const goalFields = group === "saving" && (
    <div className="inline-fields field">
      <div className="field">
        <Label htmlFor="it-goal">목표 금액 (선택)</Label>
        <AmountInput id="it-goal" value={goal} onChange={setGoal} error={shown(goalError) ? "it-goal-error" : undefined} />
        {shown(goalError) && <p className="help error" id="it-goal-error">{goalError}</p>}
      </div>
      <div className="field" style={{ marginTop: 0 }}>
        <Label htmlFor="it-goal-start">지금까지 모은 돈</Label>
        <AmountInput id="it-goal-start" value={goalStart} onChange={setGoalStart} error={shown(goalStartError) ? "it-goal-start-error" : undefined} />
        {shown(goalStartError) && <p className="help error" id="it-goal-start-error">{goalStartError}</p>}
      </div>
    </div>
  );
  const noteField = (
    <div className="field">
      <Label htmlFor="it-note">메모</Label>
      <Suggest items={noteIdeas} onPick={(x) => setNote(x.text)} label="메모 추천">
        <Input id="it-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="예: 급여통장에서 연금저축으로 자동이체" maxLength={60} autoComplete="off" />
      </Suggest>
    </div>
  );
  // 목표는 플랜 항목에만 저장된다 — 이번 달만 바꾸면 적은 목표가 말없이 버려지지 않게
  const goalDropped = group === "saving" && !forward && (goal !== (plan?.goal_amount ?? null) || goalStart !== (plan?.goal_start ?? null)) && (
    <p className="help" role="alert">
      목표 금액은 {stepped ? "‘다음 달부터도 적용’을 켰을" : `적용이 ‘${monthLabel(month)}부터 매달’일`} 때만 저장돼요
    </p>
  );
  const forwardField = (
    <div className="field">
      <div className="switchrow">
        <div>
          <div className="t">다음 달부터도 적용</div>
          <div className="s">끄면 {item ? "이번 달만 바뀌어요" : "이번 달에만 들어가요"}.</div>
        </div>
        <Switch on={forward} onChange={setForward} label="다음 달부터도 적용" />
      </div>
      {splitError && (
        <p className="help" id="it-split-error" role="alert" tabIndex={-1}>
          {splitError}
        </p>
      )}
      {goalDropped}
    </div>
  );
  const periodField = forward && (
    <div className="field">
      <div className="switchrow">
        <div>
          <div className="t">기간 정하기</div>
          <div className="s">대출·보험처럼 끝이 있거나 몇 달만 내는 항목</div>
        </div>
        <Switch on={ranged} onChange={setRanged} label="기간 정하기" />
      </div>
      {ranged && (
        <div className="inline-fields" style={{ marginTop: 8 }}>
          <div className="field" style={{ marginTop: 0 }}>
            <Label htmlFor="it-start">시작 달</Label>
            <DateField id="it-start" error={periodError && startBad ? "it-period-error" : undefined} type="month" className="input" value={startM} onChange={(e) => setStartM(e.target.value)} />
          </div>
          <div className="field" style={{ marginTop: 0 }}>
            <Label htmlFor="it-end">끝 달 (선택)</Label>
            <DateField id="it-end" error={periodError && !startBad ? "it-period-error" : undefined} type="month" className="input" value={endM} min={startM || undefined} onChange={(e) => setEndM(e.target.value)} />
          </div>
        </div>
      )}
      {periodError ? (
        <p className="help error" id="it-period-error" role="alert">
          {periodError}
        </p>
      ) : (
        later && <p className="help">이번 달에는 넣지 않고 {monthLabel(startM)}부터 들어가요.</p>
      )}
    </div>
  );

  // 단계: 질문 제목, 다음으로 넘기기(그 단계 칸만 검사), 저장 버튼 글(범위를 버튼에도)
  const question =
    step === 1 ? "무엇을 넣을까요?" : step === 2 ? "매달 얼마예요?" : group === "saving" ? "어디에 모아요?" : "어디서 나가요?";
  const next = () => {
    const err = step === 1 ? nameError : amountError;
    if (err) {
      setTried(true);
      requestAnimationFrame(() => sheetBody.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setTried(false);
    advanced.current = true;
    setStep(step === 1 ? 2 : 3);
  };
  const saveLabel = later ? `${monthLabel(startM)}부터 넣기` : forward ? "플랜에 넣기" : "이번 달에만 넣기";
  // 접힌 '더 정하기'에 무엇이 정해져 있는지 한 줄로
  const moreSummary = [forward ? (periodOn ? "기간 있음" : "매달 반복") : "이번 달만", note.trim() ? "메모" : null].filter(Boolean).join(" · ");

  // 저장하면 어떻게 되는지: 적는 중인 줄을 넣은 자료를 체크·이체와 같은 계산에 넣는다
  const preview = (() => {
    if (!open || (stepped && step < 3) || later || amount <= 0 || amountError || partsError) return null;
    const b = build((prefix, n) => `${prefix}-draft-${n}`);
    const next = draftOf(data, { months: b.months, items: b.monthRows, drop: b.dropped ? [b.dropped.id] : [] });
    return { flow: flowRows(next, month, new Set(b.monthRows.map((r) => r.id)), today), left: leftOf(next, month), sent: driftsOf(data, next, month, today) };
  })();
  const funder = !splitOn && fundedBy && fundedBy !== payer ? fundedBy : null;
  // 늦게 받는 사람이 내주면 그 월급날까지는 주인 돈으로 먼저 낸다
  const ownerFirst = funder && payer !== "joint" && paydayDate(month, s, payer) < paydayDate(month, s, funder);
  const shortOne = preview && (["a", "b"] as const).find((p) => preview.left[p] < 0);
  const result = preview && (
    <>
      <Flow
        rows={preview.flow}
        note={
          ownerFirst
            ? `${nameOf(s, payer)} 월급날이 빨라서 ${monthDay(paydayDate(month, s, funder))}까지는 ${nameOf(s, payer)} 돈으로 먼저 내요.`
            : "월급날에 옮길 돈은 체크에 할 일로 들어가요."
        }
      />
      {preview.sent.map((x, n) => (
        <section className="pl-block" key={n}>
          <h3>
            {nameOf(s, x.person)} · {monthDay(ymd(new Date(x.doneAt)))}에 이미 보냈어요
          </h3>
          <div className="pl-group">
            <Pair label="보낸 돈">
              <Money value={x.sent} />
            </Pair>
            <Pair label="바뀐 돈">
              <Money value={x.now} />
            </Pair>
            <Pair label={x.now > x.sent ? "더 보낼 돈" : "덜 보내도 되는 돈"} strong>
              <Money value={Math.abs(x.now - x.sent)} />
            </Pair>
          </div>
          <p className="pl-note">저장하면 {nameOf(s, x.person)} 체크에 바뀐 금액이 보여요.</p>
        </section>
      ))}
      <Left
        data={data}
        left={preview.left}
        note={
          <>
            {shortOne && `${nameOf(s, shortOne)} 월급이 ${num(-preview.left[shortOne])}원 부족해요. `}
            {pctA !== pctBefore && `같이 내는 돈 비율이 ${pctBefore} : ${100 - pctBefore}에서 ${pctA} : ${100 - pctA}로 바뀌어요.`}
          </>
        }
      />
    </>
  );

  // ---- 고칠 때: 한 장. 금액 → 누구 것 → 누가 낼지 → 한 줄씩 누르면 펼쳐지는 것들 → 어떻게 옮기는지 → 남는 돈 ----
  const sourceName = (x: Source) => {
    const a = data.accounts.find((v) => v.id === (x.method === "card_auto" ? x.card_id : x.account_id));
    return a?.name ?? (x.method === "cash" ? METHOD_LABEL.cash : "골라 주세요");
  };
  const mustSource = (x: Source) => sourceName(x) === "골라 주세요";
  const differ = perPerson && sourceB !== null;
  const who: Person | "ratio" | "split" = splitOn ? "split" : fundValue;
  const whoOptions: { value: Person | "ratio" | "split"; label: string }[] =
    payer === "joint"
      ? [
          { value: "ratio", label: `${pctA} : ${100 - pctA}` },
          ...(group === "allowance" ? [] : (["a", "b"] as const).map((p) => ({ value: p, label: nameOf(s, p) }))),
          { value: "split", label: "직접 나누기" },
        ]
      : [payer, other(payer)].map((p) => ({ value: p, label: nameOf(s, p) }));
  const pickWho = (v: Person | "ratio" | "split") => {
    if ((v === "split") !== split) toggleSplit(v === "split");
    setFundedBy(v === "a" || v === "b" ? v : null);
    if (v === payer) setRepay(null);
  };
  const applyText = forward ? (periodOn && endM ? `${monthLabel(month)}부터 ${monthLabel(endM)}까지` : `${monthLabel(month)}부터 매달`) : `${monthLabel(month)}만`;
  const sourceRow = (row: "source" | "src-a" | "src-b", value: string, warn: boolean, children: React.ReactNode) => (
    <div className="pl-fold">
      <Pair label={group === "saving" ? "모으는 곳" : "나가는 곳"} onClick={() => toggleRow(row)} open={openRow === row}>
        <span className={warn ? "warn" : undefined}>{value}</span>
      </Pair>
      {openRow === row && <div className="pl-open">{children}</div>}
    </div>
  );
  const picker = (key: string, value: Source, onChange: (v: Source) => void, person: Owner, target: "one" | "second" | Person, label = sourceLabel) => (
    <>
      <SourcePicker id={`it-src-${key}`} label={label} value={value} onChange={onChange} accounts={wallet} person={person} saving={group === "saving"} onAdd={() => openAdd(target)} />
      {shown(sourceError(value)) && (
        <p className="help error" tabIndex={-1} id={`it-source-error-${key}`}>
          {sourceError(value)}
        </p>
      )}
    </>
  );
  const repayOn = funder !== null && payer !== "joint";
  // 같은 달에 돌려받는 건 주인이 더 늦게 받을 때만 뜻이 있다
  const sameMonthBack = repayOn && paydayDate(month, s, payer) > paydayDate(month, s, funder);
  const backDay = repayOn && repay !== null ? paydayDate(addMonths(month, repay), s, payer) : null;

  const edit = !stepped && (
    <>
      <div className="pl-big">
        <label className="amt" style={{ "--digits": Math.max(String(amount).length, 1), "--commas": num(amount).split(",").length - 1 } as React.CSSProperties}>
          <span className="sr-only">금액</span>
          <AmountInput bare id="it-amount" className="pl-amt" value={amountValue} onChange={setTotal} aria-invalid={shown(amountError) ? true : undefined} aria-describedby={shown(amountError) ? "it-amount-err" : undefined} />
          <span aria-hidden>원</span>
        </label>
        <p className="s">{forward ? "매달" : `${monthLabel(month)}만`}</p>
        {shown(amountError) && (
          <p className="help error" id="it-amount-err">
            {amountError}
          </p>
        )}
      </div>
      <section className="pl-block">
        <h3>누구 것</h3>
        <Segmented
          label="누구 것"
          value={payer}
          onChange={(v) => {
            setPayer(v);
            setFundedBy(null);
            setRepay(null);
          }}
          options={people}
        />
      </section>
      {(payer === "joint" || group !== "allowance") && (
        <section className="pl-block">
          <h3>누가 낼지</h3>
          <Segmented label="누가 낼지" value={who} onChange={pickWho} options={whoOptions} />
          {splitError && (
            <p className="pl-note warn" id="it-split-error" role="alert" tabIndex={-1}>
              {splitError}
            </p>
          )}
        </section>
      )}
      {splitOn && (
        <section className="pl-block">
          {(["a", "b"] as const).map((p) => (
            <div className="pl-group" key={p}>
              <div className="pl-share">
                <PersonMark owner={p} size={24} />
                <Label htmlFor={`it-amt-${p}`}>{nameOf(s, p)}</Label>
                <AmountInput id={`it-amt-${p}`} value={parts[p].amount} onChange={(v) => setShare(p, v ?? 0)} error={shown(partsError) && ((!shareErrors.a && !shareErrors.b) || shareErrors[p]) ? "it-parts-err" : undefined} />
              </div>
              {sourceRow(p === "a" ? "src-a" : "src-b", sourceName(parts[p]), mustSource(parts[p]), picker(p, parts[p], (v) => setPartSource(p, v), p, p))}
            </div>
          ))}
          {shown(partsError) ? (
            <p className="help error" id="it-parts-err">
              {partsError}
            </p>
          ) : (
            <p className="pl-note">한쪽을 바꾸면 나머지가 상대 몫이 돼요.</p>
          )}
        </section>
      )}
      <section className="pl-block">
        <div className="pl-group">
          <label className="pl-pair">
            <span className="k">나가는 날</span>
            <select id="it-due" value={dueDay ?? ""} onChange={(e) => setDueDay(e.target.value ? Number(e.target.value) : null)}>
              <option value="">정하지 않음</option>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d}일
                </option>
              ))}
            </select>
            <Icon icon={ChevronDown} size={16} className="chev" />
          </label>
          {!splitOn &&
            sourceRow(
              "source",
              differ && sourceName(source) !== sourceName(sourceOfB) ? `${nameOf(s, "a")} ${sourceName(source)} · ${nameOf(s, "b")} ${sourceName(sourceOfB)}` : sourceName(source),
              mustSource(source) || (perPerson && mustSource(sourceOfB)),
              <>
                {picker(perPerson ? "a" : "one", source, setSource, perPerson && differ ? "a" : payer, "one", differ ? `${nameOf(s, "a")} 몫` : undefined)}
                {perPerson && (
                  <div className="switchrow">
                    <div className="t">{iga(nameOf(s, "b"))} 다른 곳에서 내기</div>
                    <Switch on={differ} onChange={(on) => setSourceB(on ? source : null)} label={`${iga(nameOf(s, "b"))} 다른 곳에서 내기`} />
                  </div>
                )}
                {differ && picker("b", sourceOfB, setSourceB, "b", "second", `${nameOf(s, "b")} 몫`)}
              </>,
            )}
          {payeeOn && (
            <Pair label="받는 곳" onClick={() => setPayeeOpen(true)}>
              {payeeText || "정하지 않음"}
            </Pair>
          )}
          <div className="pl-fold">
            <Pair label="적용" onClick={() => toggleRow("apply")} open={openRow === "apply"}>
              {applyText}
            </Pair>
            {openRow === "apply" && (
              <div className="pl-open">
                <Segmented
                  label="적용"
                  value={forward ? "always" : "month"}
                  onChange={(v) => setForward(v === "always")}
                  options={[
                    { value: "month", label: `${monthLabel(month)}만` },
                    { value: "always", label: `${monthLabel(month)}부터 매달` },
                  ]}
                />
                <p className="help">{forward ? "다음 달에도 이 값으로 들어가요." : item?.plan_item_id ? "다음 달에는 원래 값으로 돌아가요." : "다음 달에는 들어가지 않아요."}</p>
              </div>
            )}
          </div>
          {repayOn && (
            <div className="pl-fold">
              <Pair label="돌려받기" onClick={() => toggleRow("repay")} open={openRow === "repay"}>
                {backDay ? `${monthDay(backDay)} ${nameOf(s, payer)} 월급날` : "안 함"}
              </Pair>
              {openRow === "repay" && (
                <div className="pl-open">
                  <Segmented
                    label="돌려받기"
                    value={repay === null ? "no" : repay === 0 ? "this" : "next"}
                    onChange={(v) => setRepay(v === "no" ? null : v === "this" ? 0 : 1)}
                    options={[
                      { value: "no" as const, label: "그냥 내주기" },
                      ...(sameMonthBack || repay === 0 ? [{ value: "this" as const, label: `${monthLabel(month)}에` }] : []),
                      { value: "next" as const, label: `${monthLabel(addMonths(month, 1))}에` },
                    ]}
                  />
                  {repay === 1 && <p className="help">{monthLabel(addMonths(month, 1))} 플랜의 {nameOf(s, payer)} 돈에 ‘{nameOf(s, funder)}에게 갚기’로 들어가요.</p>}
                </div>
              )}
            </div>
          )}
          <div className="pl-fold">
            <Pair label="더 정하기" onClick={() => toggleRow("more")} open={openRow === "more"}>
              {[note.trim() ? "메모" : null, periodOn ? "기간" : null, goal ? "목표" : null].filter(Boolean).join(", ") || (group === "saving" ? "이름, 목표, 기간" : "이름, 메모, 기간")}
            </Pair>
            {openRow === "more" && (
              <div className="pl-open">
                {nameField}
                {typeField}
                {goalFields}
                {goalDropped}
                {noteField}
                {payeeOn && payeeText && (
                  <Button
                    variant="tinted"
                    size="sm"
                    onClick={() => {
                      setToAcc(null);
                      setToName("");
                    }}
                  >
                    받는 곳 지우기
                  </Button>
                )}
                {periodField}
              </div>
            )}
          </div>
        </div>
      </section>
      {result}
    </>
  );

  return (
    <Sheet
      open={open}
      page
      onOpenChange={onOpenChange}
      keep={dirty}
      className={stepped ? undefined : "planpage"}
      title={stepped ? question : item!.name}
      headerAction={
        item && (
          <Button variant="danger" size="sm" onClick={() => void del()}>
            {/* 범위는 아래 "적용"이 정한다 — 버튼 글에도 적는다 */}
            <Icon icon={Trash2} /> {delForward ? "다음 달부터도 빼기" : "이번 달만 빼기"}
          </Button>
        )
      }
      footer={
        stepped ? (
          // 이전은 위 막대의 ‹ 가 맡는다 — 같은 일을 하는 버튼을 아래에 또 두지 않는다
          <Button size="lg" block onClick={step < 3 ? next : () => void save()}>
            {step < 3 ? "다음" : saveLabel}
          </Button>
        ) : (
          <Button size="lg" block onClick={() => void save()}>
            저장
          </Button>
        )
      }
    >
      {/* 입력 칸에서 Enter 면 다음 단계로 (추천 칩·버튼의 Enter 는 그대로) */}
      <div
        ref={sheetBody}
        onKeyDown={(e) => {
          if (!stepped || step === 3 || e.key !== "Enter" || !(e.target instanceof HTMLInputElement) || e.nativeEvent.isComposing) return;
          e.preventDefault();
          next();
        }}
      >
        {stepped ? (
          <>
            <div className="it-progress">
              <span>
                {GROUP_LABEL[group]} 추가 · {step}/3
              </span>
              <StepTrack done={step} total={3} label={`3단계 중 ${step}단계`} />
            </div>
            {step === 1 && (
              <>
                {/* 추가 버튼은 화면에 하나라 종류도 여기서 고른다 */}
                {typeField}
                {nameField}
                {whoField}
                {fundField}
              </>
            )}
            {step === 2 && (
              <>
                {amountFields}
                {residualHint}
                {jointBlock}
              </>
            )}
            {step === 3 && (
              <>
                {/* 1·2단계에서 적은 것 — 누르면 처음 단계로 돌아가 고친다 */}
                <button type="button" className="it-summary" onClick={() => goBackTo(1)}>
                  <PersonMark owner={payer} size={24} />
                  <span className="t">
                    {nameOf(s, payer)} · {name.trim()} · {num(amount)}원{dueDay ? ` · 매달 ${dueDay}일` : ""}
                  </span>
                  <span className="r">바꾸기</span>
                </button>
                {/* 제목이 이미 "어디서 나가요?"라 칸 이름은 화면 읽기에만 */}
                <div className="it-src">{sourceBlock}</div>
                {payeeField}
                {goalFields}
                <Disclosure open={more} onToggle={() => setMore((v) => !v)} ruled clip>
                  더 정하기 · {moreSummary}
                </Disclosure>
                {more && (
                  <>
                    {noteField}
                    {forwardField}
                    {periodField}
                  </>
                )}
                {result}
              </>
            )}
          </>
        ) : (
          edit
        )}
      </div>
      <PayeePicker
        open={payeeOpen}
        onOpenChange={setPayeeOpen}
        exclude={new Set(fromIds as Set<string>)}
        onPick={(v) => {
          setToAcc(v.toAcc);
          setToName(v.toName);
        }}
      />
      <AddPass open={adding} onOpenChange={setAdding} owner={addTarget === "one" ? payer : addTarget === "second" ? "b" : addTarget} onSaved={added} />
    </Sheet>
  );
}

type Income = Pick<Month, "income_a" | "income_b" | "extra_income" | "extra_note">;

export function IncomeSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data, month, batch, toast } = useData();
  const s = data.settings;
  const saved = data.months.find((x) => x.id === month);
  // 빈 플랜이면 지난달(없으면 설정) 월급으로 채운 새 달 — 저장하면 그 달이 시작된다
  const m = useMemo(() => saved ?? blankMonth(data, month), [saved, data, month]);
  const [a, setA] = useState<number | null>(null);
  const [b, setB] = useState<number | null>(null);
  const [extra, setExtra] = useState<number | null>(null);
  const [tried, setTried] = useState(false);
  const [note, setNote] = useState("");
  // 월급이 이번 달만 다른지, 앞으로도 이 금액인지 — 새 달은 설정의 월급으로 시작한다
  const [always, setAlways] = useState(true);
  // 열 때만 채운다 — 다른 앱에 다녀와 다시 불러오거나 상대가 그 달을 고쳐도 적던 값이 되돌아가지 않게
  const [wasOpen, setWasOpen] = useState(false);
  const [base, setBase] = useState<Income>({ income_a: 0, income_b: 0, extra_income: 0, extra_note: "" });
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setTried(false);
      setA(m.income_a);
      setB(m.income_b);
      setExtra(m.extra_income);
      setNote(m.extra_note);
      setAlways(true);
      setBase({ income_a: m.income_a, income_b: m.income_b, extra_income: m.extra_income, extra_note: m.extra_note });
    }
  }
  // 연 뒤 고친 칸만 — 저장은 지금 줄 위에 이것만 얹어, 그사이 상대가 바꾼 다른 칸을 연 때 값으로 되돌리지 않는다
  const form: Income = { income_a: a ?? 0, income_b: b ?? 0, extra_income: extra ?? 0, extra_note: note.trim() };
  const changed = Object.fromEntries((Object.keys(form) as (keyof Income)[]).filter((k) => form[k] !== base[k]).map((k) => [k, form[k]])) as Partial<Income>;
  const dirty = Object.keys(changed).length > 0;
  const salaryChanged = changed.income_a !== undefined || changed.income_b !== undefined;
  const errors = { a: rangeError(a, MAX_AMOUNT), b: rangeError(b, MAX_AMOUNT), x: rangeError(extra, MAX_AMOUNT) };

  const saveIncome = async () => {
    const first = (["a", "b", "x"] as const).find((key) => errors[key]);
    if (first) {
      setTried(true);
      requestAnimationFrame(() => document.getElementById(`in-${first}`)?.focus());
      return;
    }
    onOpenChange(false);
    const salary = { ...(changed.income_a !== undefined ? { salary_a: changed.income_a } : {}), ...(changed.income_b !== undefined ? { salary_b: changed.income_b } : {}) };
    const forever = salaryChanged && always;
    const ok = await batch([
      ...(forever ? [upsertOp("settings", [{ ...s, ...salary }])] : []),
      saved ? { table: "months", op: "upsert", rows: [{ id: saved.id, rev: saved.rev, ...changed }] } : upsertOp("months", [{ ...m, ...changed }]),
    ]);
    if (!ok) return;
    toast(!salaryChanged ? "수입을 저장했어요" : forever ? `${monthLabel(month)}부터 매달 이 월급으로 계산해요` : `${monthLabel(month)}만 바꿨어요 · 다음 달에는 원래 월급으로 돌아가요`);
  };

  return (
    <Sheet
      open={open}
      page
      onOpenChange={onOpenChange}
      keep={dirty}
      title="이번 달 수입"
      footer={
        <Button
          size="lg"
          block
          onClick={() => void saveIncome()}
        >
          저장
        </Button>
      }
    >
      <div className="field">
        <Label htmlFor="in-a">{nameOf(s, "a")} 월급 (실수령)</Label>
        <AmountInput id="in-a" value={a} onChange={setA} error={tried && errors.a ? "in-a-error" : undefined} />
        {tried && errors.a && <p className="help error" id="in-a-error">{errors.a}</p>}
      </div>
      <div className="field">
        <Label htmlFor="in-b">{nameOf(s, "b")} 월급 (실수령)</Label>
        <AmountInput id="in-b" value={b} onChange={setB} error={tried && errors.b ? "in-b-error" : undefined} />
        {tried && errors.b && <p className="help error" id="in-b-error">{errors.b}</p>}
      </div>
      {salaryChanged && (
        <div className="field">
          <span className="label">월급은 언제까지</span>
          <Segmented
            label="월급 적용"
            value={always ? "always" : "month"}
            onChange={(v) => setAlways(v === "always")}
            options={[
              { value: "month", label: `${monthLabel(month)}만` },
              { value: "always", label: `${monthLabel(month)}부터 매달` },
            ]}
          />
        </div>
      )}
      <div className="field">
        <Label htmlFor="in-x">기타 수입</Label>
        <AmountInput id="in-x" value={extra} onChange={setExtra} error={tried && errors.x ? "in-x-error" : undefined} aria-describedby="in-x-help" />
        {tried && errors.x && <p className="help error" id="in-x-error">{errors.x}</p>}
        <Input className="input" aria-label="기타 수입 메모" placeholder="예: 명절 상여금" value={note} onChange={(e) => setNote(e.target.value)} maxLength={40} />
        <p className="help" id="in-x-help">기타 수입은 합계에만 더해지고 이체 목록에는 들어가지 않아요.</p>
      </div>
    </Sheet>
  );
}
