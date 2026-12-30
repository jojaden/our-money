"use client";

import { type MouseEvent, useRef, useState } from "react";
import { Plus } from "lucide-react";
import type { Owner, WeddingItem, WeddingPayment, WeddingSource, WeddingTiming, WeddingTodo } from "@/lib/types";
import { useData } from "@/lib/store";
import { deleteOp, upsertOp } from "@/lib/repo";
import { eul, num } from "@/lib/format";
import { blankPayment, dayOk, fromSpending, issueOf, itemView, known, MAX_DAY, MAX_WEDDING, MIN_DAY, removeItemOps, samePaid, saveItemOps, type WeddingLine } from "@/lib/wedding";
import { Chips } from "@/components/ui";
import { amountError } from "@/components/ds/logic";
import { AmountInput } from "@/components/ds/AmountInput";
import { Button } from "@/components/ds/Button";
import { Checkbox } from "@/components/ds/Checkbox";
import { DateField } from "@/components/ds/DateField";
import { Icon } from "@/components/ds/Icon";
import { InlineAlert } from "@/components/ds/InlineAlert";
import { Input } from "@/components/ds/Input";
import { Label } from "@/components/ds/Label";
import { Segmented } from "@/components/ds/Segmented";
import { Sheet } from "@/components/ds/Sheet";
import { Switch } from "@/components/ds/Switch";
import { newId } from "@/components/ItemSheet";
import { BigAmount } from "@/components/plan/BigAmount";
import { usePlanPane } from "@/components/plan/pane";
import { dayText, doubleTap, nextName, paidText, payerName, PickRow, RangeMoney, rangeText, sameText } from "./parts";
import { PaySheet, type PayPart } from "./PaySheet";

type Mode = "one" | "range" | "people";
type Kind = "money" | "todo";
const UNPAID = { paid_on: null, paid_amount: null, paid_by: null, spending_id: null, installment_months: 1 } as const;
const MAX_PEOPLE = 10_000;
const DAY_ERROR = "날짜의 해를 네 자리로 적어 주세요.";
const TIMING: Record<WeddingTiming, string> = { before: "식 전", day: "식 당일", after: "식이 끝나고" };

/** 낼 돈이나 할 일 하나를 넣고 고친다. 결제 줄도 이 창 안에서 고친 뒤 저장할 때 한 번에 보낸다 */
export function WeddingItemSheet({ open, onOpenChange, item, todo, onPlaced }: { open: boolean; onOpenChange: (v: boolean) => void; item?: WeddingItem; todo?: WeddingTodo; /** 새로 넣거나 묶음을 옮겨 저장할 때 */ onPlaced?: (item: WeddingItem) => void }) {
  const { data, today, batch, toast, moved, latest } = useData();
  const pane = usePlanPane();
  const [kind, setKind] = useState<Kind>("money");
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [group, setGroup] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [mode, setMode] = useState<Mode>("one");
  const [min, setMin] = useState<number | null>(null);
  const [max, setMax] = useState<number | null>(null);
  const [people, setPeople] = useState<number | null>(null);
  const [unit, setUnit] = useState<number | null>(null);
  const [timing, setTiming] = useState<WeddingTiming>("before");
  const [source, setSource] = useState<WeddingSource>("ours");
  const [reserve, setReserve] = useState(false);
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<WeddingPayment[]>([]);
  // 할 일
  const [owner, setOwner] = useState<Owner>("joint");
  const [due, setDue] = useState("");
  /** 창을 연 때의 결제 줄 — 저장할 때 이것과 견준다 */
  const [before, setBefore] = useState<WeddingPayment[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [paying, setPaying] = useState<{ open: boolean; line: WeddingLine | null }>({ open: false, line: null });
  const [tried, setTried] = useState(false);
  /** 그사이 같은 금액으로 적힌 것을 보고도 따로 냈다고 답한 줄, 그리고 지금 묻는 줄 */
  const [separate, setSeparate] = useState<string[]>([]);
  const [same, setSame] = useState<WeddingPayment | null>(null);
  const askedAt = useRef(0);
  const [initial, setInitial] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      const mine = item ? data.wedding_payments.filter((p) => p.item_id === item.id).sort((a, b) => Number(a.amount === null) - Number(b.amount === null) || a.sort - b.sort || a.id.localeCompare(b.id)) : [];
      setKind(todo ? "todo" : "money");
      setId(item?.id ?? newId("wi"));
      setName(item?.name ?? todo?.title ?? "");
      setGroup(item?.group_name ?? "");
      setConfirmed(item?.confirmed ?? false);
      setMode(item?.people ? "people" : item && item.amount_min !== item.amount_max ? "range" : "one");
      setMin(item ? item.amount_min : null);
      setMax(item ? item.amount_max : null);
      setPeople(item?.people ?? null);
      setUnit(item?.unit_price ?? null);
      setTiming(item?.timing ?? "before");
      setSource(item?.source ?? "ours");
      setReserve(item?.reserve ?? false);
      setNote(item?.note ?? "");
      setRows(mine);
      setBefore(mine);
      setOwner(todo?.owner ?? "joint");
      setDue(todo?.due_on ?? "");
      setEditing(null);
      setPaying({ open: false, line: null });
      setTried(false);
      setSeparate([]);
      setSame(null);
      setInitial(null);
    }
  }
  const form = JSON.stringify([kind, name, group, confirmed, mode, min, max, people, unit, timing, source, reserve, note, rows, owner, due]);
  if (open && wasOpen && initial === null) setInitial(form);
  const dirty = initial !== null && form !== initial;

  const product = (people ?? 0) * (unit ?? 0);
  const amounts = mode === "people" ? { min: product, max: product } : mode === "range" ? { min: min ?? 0, max: max ?? 0 } : { min: max ?? 0, max: max ?? 0 };
  const draft: WeddingItem = {
    ...(item ?? { sort: Math.max(0, ...data.wedding_items.map((i) => i.sort)) + 1 }),
    id,
    name: name.trim(),
    group_name: group.trim() || "기타",
    confirmed,
    amount_min: amounts.min,
    amount_max: amounts.max,
    people: mode === "people" ? people : null,
    unit_price: mode === "people" ? unit : null,
    timing,
    source,
    reserve,
    note: note.trim(),
  };
  const view = itemView(draft, rows, data.settings.wedding_date);
  const rest = rows.find((r) => r.amount === null) ?? { ...blankPayment(id), sort: 99 };
  const restPaid = rest.paid_on !== null;
  const parts = rows.filter((r) => r.amount !== null);
  const fixed = parts.reduce((n, r) => n + (r.paid_on ? 0 : r.amount!), 0);
  const restLeft = { min: Math.max(0, amounts.min - view.paid - fixed), max: Math.max(0, amounts.max - view.paid - fixed) };
  const patch = (row: WeddingPayment, p: Partial<WeddingPayment>) => setRows((x) => (x.some((r) => r.id === row.id) ? x.map((r) => (r.id === row.id ? { ...r, ...p } : r)) : [...x, { ...row, ...p }]));
  const lineOf = (p: WeddingPayment): WeddingLine => ({
    item: draft,
    payment: p,
    virtual: false,
    amount: p.paid_on ? { min: p.paid_amount!, max: p.paid_amount! } : p.amount === null ? restLeft : { min: p.amount, max: p.amount },
    paid: p.paid_on !== null,
    due: p.due_on ?? (timing === "day" ? (data.settings.wedding_date ?? null) : null),
    label: p.name || (parts.length ? (p.amount === null ? "잔금" : "나눠 내기") : ""),
  });

  const dueError = kind === "todo" && due && !dayOk(due) ? DAY_ERROR : null;
  const nameError = name.trim() ? null : kind === "todo" ? "할 일을 적어 주세요." : "이름을 적어 주세요.";
  const amountIssue =
    kind === "todo" || restPaid
      ? null
      : mode === "people"
        ? !people || !unit
          ? "인원과 한 사람 값을 적어 주세요."
          : people > MAX_PEOPLE
            ? `${num(MAX_PEOPLE)}명까지 적을 수 있어요.`
            : amountError(product, MAX_WEDDING)
        : max === null
          ? "금액을 적어 주세요."
          : (amountError(max, MAX_WEDDING, 1) ?? (mode === "range" && (min ?? 0) > max ? "앞 금액이 뒤 금액보다 커요." : null));
  const lastPaid = view.lines.filter((l) => l.paid).at(-1);
  const paidSay = !lastPaid ? null : amountIssue ? `${num(view.paid)}원 냈어요` : view.left.max > 0 ? `${num(view.paid)}원 냈고 ${rangeText(view.left)} 남았어요` : `${dayText(lastPaid.payment.paid_on!, today)}에 모두 냈어요`;
  const partError = kind === "todo" ? null : rows.some((r) => !r.paid_on && r.due_on && !dayOk(r.due_on)) ? DAY_ERROR : parts.some((r) => !r.paid_on && amountError(r.amount, MAX_WEDDING, 1)) ? "나눠 낼 금액을 적어 주세요." : !restPaid && fixed > 0 && view.paid + fixed > amounts.max ? `나눠 낸 돈이 총액보다 ${num(view.paid + fixed - amounts.max)}원 많아요. 금액을 고쳐 주세요.` : null;

  /** 이 창에서 새로 낸 것과 같은 금액이 그사이 같은 항목에 적혔는가 */
  const sameNow = () => {
    const mine = rows.filter((r) => r.paid_on && !before.some((b) => b.id === r.id && b.paid_on));
    const known = new Set([...before.filter((b) => b.paid_on), ...rows].map((r) => r.id).concat(separate));
    for (const r of mine) {
      const hit = samePaid(latest() ?? data, id, r.paid_amount!, known);
      if (hit) return hit;
    }
    return null;
  };
  const save = async (e: MouseEvent) => {
    if (nameError || amountIssue || partError || dueError) {
      setTried(true);
      const at = nameError ? "wd-name" : dueError ? "wd-due" : amountIssue ? (mode === "people" ? "wd-people" : "wd-amount") : "wd-parts";
      requestAnimationFrame(() => {
        const el = document.getElementById(at);
        el?.scrollIntoView({ block: "center" });
        el?.focus({ preventScroll: true });
      });
      return;
    }
    const twin = kind === "money" ? sameNow() : null;
    if (twin && twin.id !== same?.id) {
      setSame(twin);
      askedAt.current = e.timeStamp;
      requestAnimationFrame(() => {
        const el = document.getElementById("wd-same-item");
        el?.scrollIntoView({ block: "center" });
        el?.focus({ preventScroll: true });
      });
      return;
    }
    if (twin && doubleTap(askedAt.current, e)) return;
    onOpenChange(false);
    if (kind === "todo") {
      const row: WeddingTodo = { ...(todo ? known(todo) : { id: newId("wt"), done_on: null, done_by: null, sort: Math.max(0, ...data.wedding_todos.map((t) => t.sort)) + 1 }), title: name.trim(), owner, due_on: due || null };
      if (await batch([upsertOp("wedding_todos", [row])])) toast(todo ? "고쳤어요" : "할 일을 넣었어요 · 끝내면 체크에서 눌러요");
      return;
    }
    if (item?.group_name !== draft.group_name) onPlaced?.(draft);
    if (await batch(saveItemOps(before, draft, rows))) toast(item ? "고쳤어요" : `${eul(draft.name)} 넣었어요`);
  };
  const drop = async () => {
    if (todo) {
      onOpenChange(false);
      if (await batch([deleteOp("wedding_todos", [todo.id])])) toast("할 일을 뺐어요", () => void batch([upsertOp("wedding_todos", [todo])]));
      return;
    }
    if (!item) return;
    const ops = removeItemOps(data, item.id);
    if (!ops) return toast("낸 돈이 적혀 있어요 · 낸 것을 먼저 취소하고 저장해 주세요", undefined, { key: "wd-paid" });
    onOpenChange(false);
    if (await batch(ops)) toast(`${eul(item.name)} 뺐어요`, () => void batch(saveItemOps([], item, before)));
  };

  const onPay = (row: WeddingPayment, money: Partial<WeddingPayment> & { paid_amount: number }, part?: PayPart, twin?: string) => {
    if (twin) setSeparate((x) => [...x, twin]);
    // 금액을 적지 않고 낸 것부터 적은 줄은 낸 금액이 그 줄의 금액이다 (DB 는 0원 줄을 받지 않는다)
    if (part) setRows((x) => [...x, { ...blankPayment(id, part.id), name: part.name, amount: money.paid_amount, sort: x.length, ...money }]);
    else patch(row, row.amount === 0 ? { ...money, amount: money.paid_amount } : money);
    // 총액을 덜 적었거나 잘못 적은 채 남은 돈을 모두 냈으면 낸 금액이 총액이다 — 내고 나면 총액 칸이 숨어 고칠 수 없다
    if (!part && row.amount === null && amountIssue) {
      const total = Math.min(MAX_WEDDING, view.paid + fixed + money.paid_amount);
      setMode("one");
      setMin(total);
      setMax(total);
    }
  };

  const issues = kind === "money" ? rows.flatMap((r) => {
    const s = moved.get(r.spending_id ?? "");
    const issue = issueOf(r, s);
    return issue && s ? [{ r, s, issue }] : [];
  }) : [];

  const lineRow = (p: WeddingPayment) => {
    const l = lineOf(p);
    const isRest = p.amount === null;
    const label = l.label || "한 번에 내기";
    const show = editing === p.id;
    return (
      <li key={p.id}>
        <div className="wd-line">
          <Checkbox on={l.paid} label={l.paid ? `${label} 낸 것 취소` : `${label} 냈어요`} onToggle={() => (l.paid ? patch(p, UNPAID) : setPaying({ open: true, line: l }))} />
          <button type="button" aria-expanded={show} onClick={() => setEditing(show ? null : p.id)}>
            <span className="t">{label}</span>
            <RangeMoney value={l.amount} />
            <span className="s">{l.paid ? paidText(data, l, today) : l.due ? `${dayText(l.due, today)}에 내요` : "날짜를 정하지 않았어요"}</span>
          </button>
        </div>
        {show && (
          <div className="pl-open">
            {l.paid ? (
              <Button variant="tinted" onClick={() => patch(p, UNPAID)}>
                낸 것 취소
              </Button>
            ) : (
              <>
                {!isRest && (
                  <>
                    <div className="field">
                      <Label htmlFor={`wd-n-${p.id}`}>이름</Label>
                      <Input id={`wd-n-${p.id}`} className="input" value={p.name} maxLength={20} placeholder="예: 계약금" autoComplete="off" onChange={(e) => patch(p, { name: e.target.value })} />
                    </div>
                    <div className="field">
                      <Label htmlFor={`wd-a-${p.id}`}>금액</Label>
                      <AmountInput id={`wd-a-${p.id}`} value={p.amount || null} onChange={(v) => patch(p, { amount: v ?? 0 })} />
                    </div>
                  </>
                )}
                <div className="field">
                  <Label htmlFor={`wd-d-${p.id}`}>낼 날</Label>
                  <DateField id={`wd-d-${p.id}`} className="input" min={MIN_DAY} max={MAX_DAY} value={p.due_on ?? ""} onChange={(e) => patch(p, { due_on: e.target.value || null })} clear={{ label: "날짜 지우기", onClear: () => patch(p, { due_on: null }) }} />
                </div>
                {!isRest && (
                  <Button variant="tinted" onClick={() => setRows((x) => x.filter((r) => r.id !== p.id))}>
                    이 줄 빼기
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </li>
    );
  };

  const nameField = (
    <div className="field">
      <Label htmlFor="wd-name">{kind === "todo" ? "할 일" : "이름"}</Label>
      <Input id="wd-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "todo" ? "예: 청첩장 문구 정하기" : "예: 예식장"} maxLength={kind === "todo" ? 60 : 40} autoComplete="off" aria-invalid={tried && nameError ? true : undefined} aria-describedby={tried && nameError ? "wd-name-err" : undefined} />
      {tried && nameError && (
        <p className="help error" id="wd-name-err">
          {nameError}
        </p>
      )}
    </div>
  );
  const groups = [...new Set(data.wedding_items.map((i) => i.group_name))];

  return (
    <>
      <Sheet
        {...pane}
        open={open}
        onOpenChange={onOpenChange}
        typing
        className="wd-sheet"
        keep={dirty}
        title={item?.name ?? (todo ? "할 일" : "결혼 준비에 넣기")}
        footer={
          <>
            {(item || todo) && (
              <Button size="lg" variant="danger" onClick={() => void drop()}>
                빼기
              </Button>
            )}
            <Button size="lg" block onClick={(e) => void save(e)}>
              {same ? "그대로 저장" : "저장"}
            </Button>
          </>
        }
      >
        {!item && !todo && (
          <Segmented<Kind>
            label="무엇을 넣을까요"
            value={kind}
            onChange={(k) => {
              setKind(k);
              setTried(false);
            }}
            options={[
              { value: "money", label: "낼 돈" },
              { value: "todo", label: "할 일" },
            ]}
          />
        )}
        {kind === "todo" ? (
          <>
            {nameField}
            <div className="field">
              <span className="label">누가 하나요</span>
              <Segmented<Owner> label="누가 하나요" value={owner} onChange={setOwner} options={(["joint", "a", "b"] as const).map((p) => ({ value: p, label: payerName(data, p) }))} />
            </div>
            <div className="field">
              <Label htmlFor="wd-due">언제까지</Label>
              <DateField id="wd-due" className="input" min={MIN_DAY} max={MAX_DAY} value={due} onChange={(e) => setDue(e.target.value)} clear={{ label: "날짜 지우기", onClear: () => setDue("") }} aria-invalid={tried && dueError ? true : undefined} aria-describedby={tried && dueError ? "wd-due-err" : undefined} />
              {tried && dueError && (
                <p className="help error" id="wd-due-err">
                  {dueError}
                </p>
              )}
            </div>
          </>
        ) : (
          <>
            {same && (
              <div id="wd-same-item" tabIndex={-1}>
                <InlineAlert error>{sameText(data, draft.name, same, today)} 같은 돈이면 여기서 낸 것을 취소하고 저장해 주세요.</InlineAlert>
              </div>
            )}
            {issues.map(({ r, s, issue }) => (
              <div key={r.id} className="wd-issue">
                <InlineAlert>
                  {issue === "canceled"
                    ? `${dayText(s.date, today)} 카드 기록이 취소됐어요. 결제를 취소한 것이면 낸 것을 취소해 주세요.`
                    : `옮긴 카드 기록이 ${dayText(s.date, today)} ${num(s.amount)}원으로 바뀌었어요.`}
                </InlineAlert>
                <div className="wd-two">
                  {issue === "canceled" ? (
                    <Button variant="tinted" onClick={() => void batch([upsertOp("spendings", [{ ...s, review: (s.review ?? []).filter((x) => x !== "canceled") }])])}>
                      그대로 두기
                    </Button>
                  ) : (
                    <Button variant="tinted" onClick={() => patch(r, { ...fromSpending(s), paid_by: r.paid_by })}>
                      기록대로 맞추기
                    </Button>
                  )}
                  <Button variant="tinted" onClick={() => patch(r, UNPAID)}>
                    낸 것 취소
                  </Button>
                </div>
              </div>
            ))}
            {!item && nameField}
            {restPaid ? (
              <div className="pl-big">
                <p className="wd-big">
                  <RangeMoney value={view.total} />
                </p>
                <p className="s">{[mode === "people" && people && unit && `${num(people)}명 × ${num(unit)}원`, paidSay].filter(Boolean).join(" · ")}</p>
              </div>
            ) : (
              <>
                {mode === "one" ? (
                  <BigAmount
                    id="wd-amount"
                    value={max}
                    onChange={(v) => {
                      setMax(v);
                      setMin(v);
                    }}
                    error={tried ? amountIssue : null}
                  >
                    총액{paidSay && ` · ${paidSay}`}
                  </BigAmount>
                ) : (
                  <>
                    <div className="pl-big">
                      <p className="wd-big">
                        <RangeMoney value={amounts} />
                      </p>
                      <p className="s">
                        {mode === "people" ? "인원과 한 사람 값을 곱했어요" : "가장 적을 때와 많을 때"}
                        {paidSay && ` · ${paidSay}`}
                      </p>
                    </div>
                    <div className="wd-two">
                      <div className="field">
                        <Label htmlFor={mode === "people" ? "wd-people" : "wd-min"}>{mode === "people" ? "인원" : "적으면"}</Label>
                        {mode === "people" ? <AmountInput id="wd-people" unit="명" value={people} onChange={setPeople} /> : <AmountInput id="wd-min" value={min} onChange={setMin} />}
                      </div>
                      <div className="field">
                        <Label htmlFor={mode === "people" ? "wd-unit" : "wd-amount"}>{mode === "people" ? "한 사람 값" : "많으면"}</Label>
                        {mode === "people" ? <AmountInput id="wd-unit" value={unit} onChange={setUnit} /> : <AmountInput id="wd-amount" value={max} onChange={setMax} />}
                      </div>
                    </div>
                    {mode === "people" && (unit ?? 0) > 0 && <p className="pl-note">인원이 10명 늘면 {num((unit ?? 0) * 10)}원 더 나와요</p>}
                    {tried && amountIssue && (
                      <p className="pl-note warn" role="alert">
                        {amountIssue}
                      </p>
                    )}
                  </>
                )}
                <section className="pl-block">
                  <h3>금액이 정해졌나요</h3>
                  <Segmented<"no" | "yes">
                    label="금액이 정해졌나요"
                    value={confirmed ? "yes" : "no"}
                    onChange={(v) => {
                      setConfirmed(v === "yes");
                      if (v === "yes" && mode === "range") {
                        setMode("one");
                        setMin(max);
                      }
                    }}
                    options={[
                      { value: "no", label: "예상" },
                      { value: "yes", label: "확정" },
                    ]}
                  />
                  <div className="wd-mode">
                    <Chips<Mode>
                      label="금액 적는 방법"
                      value={mode}
                      onChange={(m) => {
                        setMode(m);
                        if (m === "one") setMin(max);
                      }}
                      options={[{ value: "one", label: "한 금액" }, ...(confirmed ? [] : [{ value: "range" as const, label: "얼마에서 얼마" }]), { value: "people", label: "인원 × 한 사람 값" }]}
                    />
                  </div>
                </section>
              </>
            )}

            <section className="pl-block" id="wd-parts" tabIndex={-1}>
              <h3>{parts.length > 0 ? "나눠 내기" : "내는 날"}</h3>
              <ul className="pl-group">
                {parts.map(lineRow)}
                {(restPaid || restLeft.max > 0 || parts.length === 0) && lineRow(rest)}
              </ul>
              {tried && partError && (
                <p className="pl-note warn" role="alert">
                  {partError}
                </p>
              )}
              <button
                type="button"
                className="wd-more"
                onClick={() => {
                  const next = { ...blankPayment(id, newId("wp")), name: nextName(rows), amount: 0, sort: rows.length };
                  setRows((x) => [...x, next]);
                  setEditing(next.id);
                }}
              >
                <Icon icon={Plus} size={20} />
                {nextName(rows)} 넣기
              </button>
            </section>

            <section className="pl-block">
              <h3>어떤 돈으로 내나요</h3>
              <Segmented<WeddingSource>
                label="어떤 돈으로 내나요"
                value={source}
                onChange={setSource}
                options={[
                  { value: "ours", label: "우리 돈" },
                  { value: "gift", label: "축의금" },
                ]}
              />
            </section>

            <section className="pl-block">
              <div className="pl-group">
                <PickRow id="wd-timing" label="언제 내나요" value={timing} onChange={(v) => setTiming(v as WeddingTiming)}>
                  {(Object.keys(TIMING) as WeddingTiming[]).map((t) => (
                    <option key={t} value={t}>
                      {TIMING[t]}
                    </option>
                  ))}
                </PickRow>
                <div className="pl-pair">
                  <span className="k">
                    <span className="pl-way">
                      예비비 <small>쓸 일이 생기면 내요. 체크에는 나오지 않아요</small>
                    </span>
                  </span>
                  <Switch on={reserve} onChange={setReserve} label="예비비" />
                </div>
              </div>
            </section>

            <section className="pl-block">
              <div className="pl-group">
                <div className="pl-open wd-fields">
                  {item && nameField}
                  <div className="field">
                    <Label htmlFor="wd-group">묶음</Label>
                    <Input id="wd-group" className="input" value={group} onChange={(e) => setGroup(e.target.value)} placeholder="비우면 ‘기타’에 넣어요" maxLength={20} autoComplete="off" />
                    {groups.length > 0 && <Chips label="있는 묶음에서 고르기" value={groups.includes(group.trim()) ? group.trim() : null} onChange={setGroup} options={groups.map((g) => ({ value: g, label: g }))} />}
                  </div>
                  <div className="field">
                    <Label htmlFor="wd-note">메모</Label>
                    <Input id="wd-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} autoComplete="off" />
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </Sheet>
      <PaySheet open={paying.open} line={paying.line} rows={rows} before={before} onOpenChange={(v) => setPaying((x) => ({ ...x, open: v }))} onPay={(money, part, twin) => paying.line && onPay(paying.line.payment, money, part, twin)} />
    </>
  );
}
