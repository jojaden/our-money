"use client";

import { type MouseEvent, useRef, useState } from "react";
import type { Data, Owner, PayKind, WeddingPayment } from "@/lib/types";
import { useData } from "@/lib/store";
import { nameOf } from "@/lib/calc";
import { num } from "@/lib/format";
import { haptic } from "@/lib/native";
import { dayOk, fromSpending, lineName, MAX_WEDDING, MIN_DAY, recordsFor, samePaid, type PaidFields, type WeddingLine } from "@/lib/wedding";
import { amountError } from "@/components/ds/logic";
import { Button } from "@/components/ds/Button";
import { Checkbox } from "@/components/ds/Checkbox";
import { DateField } from "@/components/ds/DateField";
import { InlineAlert } from "@/components/ds/InlineAlert";
import { RadioGroup, radioTab } from "@/components/ds/RadioGroup";
import { Segmented } from "@/components/ds/Segmented";
import { Sheet } from "@/components/ds/Sheet";
import { Switch } from "@/components/ds/Switch";
import { newId } from "@/components/ItemSheet";
import { BigAmount } from "@/components/plan/BigAmount";
import { dayText, doubleTap, KIND_LABEL, nextName, payerName, PickRow, rangeText, sameText, settleNote } from "./parts";

const INSTALLMENTS = [1, 2, 3, 4, 5, 6, 10, 12, 24];
const NONE = "none";

export type PayPart = { keepRest: true; id: string; name: string };

/** 냈어요 — 실제로 낸 금액과 누가 무엇으로 냈는지. 가계부에 이미 적힌 카드 기록이 있으면 그것을 옮긴다 */
export function PaySheet({
  open,
  onOpenChange,
  line,
  rows,
  before = [],
  onPay,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  line: WeddingLine | null;
  /** 같은 항목의 결제 줄 — 나눠 낸 이름을 잇고, 아직 저장하지 않은 이음을 또 고르지 않게 */
  rows: WeddingPayment[];
  /** 항목 창을 연 때의 결제 줄 — 그 창에서 취소한 것을 새로 적힌 것으로 묻지 않게 */
  before?: WeddingPayment[];
  /** same 은 같은 금액이 이미 적힌 것을 보고도 따로 냈다고 답한 줄 */
  onPay: (money: PaidFields, part?: PayPart, same?: string) => void;
}) {
  const { data, today, me, moved, latest } = useData();
  const cards = data.accounts.filter((a) => a.kind === "card" && !a.archived).sort((a, b) => a.sort - b.sort);
  const [amount, setAmount] = useState<number | null>(null);
  const [by, setBy] = useState<Owner>(me);
  const [kind, setKind] = useState<PayKind>("card");
  const [card, setCard] = useState("");
  const [months, setMonths] = useState(1);
  const [day, setDay] = useState(today);
  // 가계부 기록: null 은 아직 고르지 않음, NONE 은 옮기지 않음
  const [record, setRecord] = useState<string | null>(null);
  const [keepRest, setKeepRest] = useState(true);
  const [tried, setTried] = useState(false);
  /** 창을 연 때 이미 낸 줄, 그리고 그 뒤 같은 금액으로 적힌 것을 물어본 줄 */
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [asked, setAsked] = useState<string | null>(null);
  const askedAt = useRef(0);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && line) {
      const p = line.payment;
      setAmount(line.amount.min === line.amount.max && line.amount.max > 0 ? line.amount.max : null);
      setBy(me);
      setKind(p.pay_kind ?? "card");
      setCard((cards.find((c) => c.id === p.account_id) ?? cards.find((c) => c.owner === me) ?? cards[0])?.id ?? "");
      setMonths(p.installment_months);
      setDay(today);
      setRecord(null);
      setKeepRest(line.item.confirmed);
      setTried(false);
      setSeen(new Set([...rows, ...before].filter((r) => r.paid_on).map((r) => r.id)));
      setAsked(null);
    }
  }
  if (!line) return null;

  const invalid = amountError(amount, MAX_WEDDING, 1) ?? (amount === null ? "낸 금액을 적어 주세요." : null);
  const records = kind === "card" && !invalid ? recordsFor(data, amount!, today, { itemId: line.item.id, rows, moved }) : [];
  // 하나뿐이면 골라 둔 채 보여 주고, 여럿이면 고르게 한다
  const chosen = record ?? (records.length === 1 ? records[0].id : null);
  const picked = records.find((s) => s.id === chosen) ?? null;
  const settled = picked && settleNote(data, picked);
  const unsure = records.length > 1 && !picked && chosen !== NONE;
  const isRest = line.payment.amount === null;
  const over = isRest && !invalid ? line.amount.max - amount! : 0;
  const noCard = kind === "card" && !picked && !card;
  const badDay = !picked && (!dayOk(day) || day > today);

  const paid = rows.reduce((n, r) => n + (r.paid_amount ?? 0), 0);
  const facts = [paid > 0 && `지금까지 ${num(paid)}원 냈어요`, line.item.source === "gift" && "축의금으로 내요"].filter(Boolean).join(" · ");
  const part = over > 0 && keepRest;
  // 같은 줄을 다시 내는 것은 서버가 rev 로 막는다 — 물을 것은 줄이 따로 생기는 때뿐
  const sameIn = (d: Data) => (invalid ? null : samePaid(d, line.item.id, amount!, part ? seen : new Set([...seen, line.payment.id])));
  const same = asked ? sameIn(data) : null;

  const recordText = (id: string) => {
    const s = records.find((x) => x.id === id)!;
    return [dayText(s.date, today), data.accounts.find((a) => a.id === s.account_id)?.name, s.memo].filter(Boolean).join(" · ");
  };
  const pay = (e: MouseEvent) => {
    if (invalid || unsure || noCard || badDay) {
      setTried(true);
      requestAnimationFrame(() => document.getElementById(invalid ? "wd-pay" : unsure ? "wd-records" : badDay ? "wd-day" : "wd-card")?.focus());
      return;
    }
    const twin = sameIn(latest() ?? data);
    if (twin && twin.id !== asked) {
      setAsked(twin.id);
      askedAt.current = e.timeStamp;
      requestAnimationFrame(() => document.getElementById("wd-same")?.focus());
      return;
    }
    if (twin && doubleTap(askedAt.current, e)) return;
    const money: PaidFields = picked
      ? { ...fromSpending(picked), paid_by: by }
      : { paid_on: day, paid_amount: amount!, paid_by: by, pay_kind: kind, account_id: kind === "card" ? card : null, installment_months: kind === "card" ? months : 1, spending_id: null };
    haptic(14);
    onOpenChange(false);
    onPay(money, part ? { keepRest: true, id: newId("wp"), name: nextName(rows) } : undefined, twin?.id);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      typing
      className="wd-sheet"
      keep={false}
      title={line.item.name ? `${lineName(line)} 냈어요` : "냈어요"}
      footer={
        same ? (
          <>
            <Button size="lg" variant="tinted" onClick={(e) => !doubleTap(askedAt.current, e) && onOpenChange(false)}>
              같은 돈이에요
            </Button>
            <Button size="lg" block onClick={pay}>
              따로 냈어요
            </Button>
          </>
        ) : (
          <Button size="lg" block onClick={pay}>
            냈어요
          </Button>
        )
      }
    >
      {same && (
        <div id="wd-same" tabIndex={-1}>
          <InlineAlert error>{sameText(data, line.item.name, same, today)} 같은 돈이면 다시 적지 않아도 돼요.</InlineAlert>
        </div>
      )}
      <BigAmount id="wd-pay" value={amount} onChange={setAmount} error={tried ? invalid : null}>
        {line.amount.min === line.amount.max ? "예상과 다르면 실제 낸 금액으로 고쳐요" : `예상 ${rangeText(line.amount)} · 실제 낸 금액을 적어요`}
        {facts && (
          <>
            <br />
            {facts}
          </>
        )}
      </BigAmount>
      <section className="pl-block">
        <h3>누가 냈나요</h3>
        <Segmented<Owner> label="누가 냈나요" value={by} onChange={setBy} options={(["a", "b", "joint"] as const).map((p) => ({ value: p, label: payerName(data, p) }))} />
      </section>
      <section className="pl-block">
        <h3>무엇으로 냈나요</h3>
        <Segmented<PayKind> label="무엇으로 냈나요" value={kind} onChange={setKind} options={(["card", "transfer", "cash"] as const).map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
      </section>
      {records.length > 0 && (
        <section className="pl-block" id="wd-records" tabIndex={-1}>
          <h3>{records.length > 1 ? "가계부에 같은 금액이 여러 번 있어요. 어느 것인가요" : "가계부에 적힌 기록이 있어요"}</h3>
          {records.length === 1 ? (
            <div className="pl-group wd-record">
              <Checkbox on={picked !== null} onToggle={() => setRecord(picked ? NONE : records[0].id)} label="이 기록을 결혼 준비로 옮기기" />
              <p>
                <b>{num(records[0].amount)}원을 옮겨요</b>
                <span>{recordText(records[0].id)}</span>
              </p>
            </div>
          ) : (
            <RadioGroup className="pl-group" aria-label="옮길 가계부 기록">
              {[...records.map((s) => s.id), NONE].map((id, i) => (
                <button key={id} type="button" className="pl-radio" role="radio" aria-checked={chosen === id} tabIndex={radioTab(chosen === id, i, chosen !== null)} onClick={() => setRecord(id)}>
                  <i aria-hidden="true" />
                  <span>{id === NONE ? "여기에 없어요" : recordText(id)}</span>
                </button>
              ))}
            </RadioGroup>
          )}
          {tried && unsure && (
            <p className="pl-note warn" role="alert">
              옮길 기록을 골라 주세요.
            </p>
          )}
          {picked && <p className="pl-note">생활비와 예산에서 빠지고 결혼 준비에만 남아요. 카드값은 그대로예요.</p>}
          {settled && <p className="pl-note warn">{settled}</p>}
        </section>
      )}
      {!picked && (
        <section className="pl-block">
          <div className="pl-group">
            {kind === "card" && cards.length > 0 && (
              <>
                <PickRow id="wd-card" label="어떤 카드" value={card} onChange={setCard}>
                  {cards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {nameOf(data.settings, c.owner)}
                    </option>
                  ))}
                </PickRow>
                <PickRow id="wd-months" label="할부" value={String(months)} onChange={(v) => setMonths(Number(v))}>
                  {[...new Set([...INSTALLMENTS, months])]
                    .sort((a, b) => a - b)
                    .map((n) => (
                      <option key={n} value={n}>
                        {n === 1 ? "일시불" : `${n}개월`}
                      </option>
                    ))}
                </PickRow>
              </>
            )}
            <label className="pl-pair" htmlFor="wd-day">
              <span className="k">낸 날</span>
              <DateField id="wd-day" className="input wd-date" value={day} min={MIN_DAY} max={today} onChange={(e) => setDay(e.target.value)} />
            </label>
          </div>
          {kind === "card" && <p className="pl-note">{cards.length === 0 ? "지갑에 카드를 먼저 넣어 주세요. 카드를 알아야 카드값에 넣을 수 있어요." : "그 카드의 카드값에 들어가요. 생활비와 예산에는 들어가지 않아요."}</p>}
          {tried && badDay && (
            <p className="pl-note warn" role="alert">
              {day > today ? "낸 날은 오늘까지로 골라 주세요." : "낸 날의 해를 네 자리로 적어 주세요."}
            </p>
          )}
        </section>
      )}
      {over > 0 && (
        <section className="pl-block">
          <div className="pl-group">
            <div className="pl-pair">
              <span className="k">나머지 {num(over)}원은 다음에 낼게요</span>
              <Switch on={keepRest} onChange={setKeepRest} label="나머지는 다음에 낼게요" />
            </div>
          </div>
          {!keepRest && <p className="pl-note">이 금액으로 다 낸 것으로 적어요.</p>}
        </section>
      )}
    </Sheet>
  );
}
