"use client";

import { useState } from "react";
import type { MonthInflow, Person } from "@/lib/types";
import { blankMonth, useData } from "@/lib/store";
import { deleteOp, upsertOp } from "@/lib/repo";
import { itemsOf, monthRow, nameOf, ratioA, stashId } from "@/lib/calc";
import { draftOf, flowRows, leftOf, stashRow } from "@/lib/plan";
import { monthLabel, num } from "@/lib/format";
import { MAX_AMOUNT } from "@/components/ds/logic";
import { Sheet } from "@/components/ds/Sheet";
import { Button } from "@/components/ds/Button";
import { Input } from "@/components/ds/Input";
import { Label } from "@/components/ds/Label";
import { Segmented } from "@/components/ds/Segmented";
import { newId } from "@/components/ItemSheet";
import { BigAmount } from "./BigAmount";
import { Block, Flow, Left } from "./parts";
import { StashFields, stashError } from "./StashFields";
import { usePlanPane } from "./pane";

/** 월급 말고 이번 달에 들어온 돈. 받은 사람의 남는 돈에만 더하고 공동비 비율은 그대로 둔다 */
export function ExtraSheet({ open, inflow, onOpenChange }: { open: boolean; inflow?: MonthInflow; onOpenChange: (v: boolean) => void }) {
  const { data, month, today, me, batch, toast } = useData();
  const pane = usePlanPane();
  const s = data.settings;
  const saved = data.months.find((x) => x.id === month);
  const [amount, setAmount] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [person, setPerson] = useState<Person | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [stash, setStash] = useState<number | null>(null);
  // 사람을 정하지 않고 합계에만 더하던 예전 기타 수입 — 받은 사람을 고르면 새 자리로 옮긴다
  const [legacy, setLegacy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [tried, setTried] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      const old = !inflow && (saved?.extra_income ?? 0) > 0;
      setLegacy(old);
      setAmount(inflow?.amount ?? (old ? saved!.extra_income : null));
      setName(inflow?.name ?? (old ? saved!.extra_note : ""));
      setPerson(inflow?.person ?? (old ? null : me));
      setTo(null);
      setStash(null);
      setDirty(false);
      setTried(false);
    }
  }
  const took = inflow?.kind === "withdraw";
  const amountError = !amount ? "금액을 적어 주세요." : amount > MAX_AMOUNT ? `${num(MAX_AMOUNT)}원까지 적을 수 있어요.` : null;
  const placeError = stashError(to, stash, amount ?? 0);
  const account = data.accounts.find((a) => a.id === to);
  const rowOf = (key: string) => (person && account && stash ? stashRow(data, month, person, account, stash, key) : null);
  const inflowOf = (id: string): MonthInflow | null =>
    person && amount ? { ...(inflow ?? { id, month, kind: "extra", account_id: null, plan_item_id: null }), person, amount, name: name.trim() } : null;
  const draft = inflowOf("new");
  const kept = rowOf("new");
  const next = draftOf(data, { items: kept ? [kept] : [], inflows: draft ? [draft] : [] });
  const pct = Math.round(ratioA(s, monthRow(data, month), itemsOf(data, month)) * 100);
  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    setDirty(true);
    set(v);
  };

  const save = async () => {
    if (amountError || !person || placeError) {
      setTried(true);
      requestAnimationFrame(() => (amountError ? document.getElementById("ex-amount") : placeError ? document.getElementById("stash-amount") : document.querySelector<HTMLElement>("#ex-who button"))?.focus());
      return;
    }
    const row = inflowOf(newId("in"))!;
    // 옮겨 둘 저축은 들어온 돈의 id 로 만든다 — 들어온 돈을 빼면 함께 찾아 뺀다
    const moved = inflow && data.month_items.find((i) => i.id === stashId(month, inflow.id));
    const item = moved ? (moved.payer === person ? null : { ...moved, payer: person }) : rowOf(row.id);
    onOpenChange(false);
    const ok = await batch([
      ...(!saved ? [upsertOp("months", [blankMonth(data, month)])] : legacy ? [{ table: "months" as const, op: "upsert" as const, rows: [{ id: saved.id, rev: saved.rev, extra_income: 0, extra_note: "" }] }] : []),
      ...(item ? [upsertOp("month_items", [item])] : []),
      upsertOp("month_inflows", [row]),
    ]);
    if (!ok) return;
    toast(
      inflow ? "고쳤어요" : `${nameOf(s, person)} 남는 돈에 ${num(row.amount)}원을 더했어요`,
      inflow || legacy ? undefined : () => void batch([...(item ? [deleteOp("month_items", [item.id])] : []), deleteOp("month_inflows", [row.id])]),
    );
  };
  const drop = async () => {
    if (!inflow) return;
    onOpenChange(false);
    const moved = data.month_items.filter((i) => i.id === stashId(month, inflow.id));
    if (!(await batch([...(moved.length ? [deleteOp("month_items", moved.map((i) => i.id))] : []), deleteOp("month_inflows", [inflow.id])]))) return;
    toast(moved.length ? `옮겨 두기로 한 ${num(moved[0].amount)}원도 함께 뺐어요` : "뺐어요", () =>
      void batch([...(moved.length ? [upsertOp("month_items", moved)] : []), upsertOp("month_inflows", [inflow])]),
    );
  };

  return (
    <Sheet
      {...pane}
      open={open}
      onOpenChange={onOpenChange}
      page
      keep={dirty}
      className="planpage"
      title={took ? "꺼내 쓰는 돈" : "더 들어온 돈"}
      footer={
        <>
          {inflow && (
            <Button size="lg" variant="danger" onClick={() => void drop()}>
              빼기
            </Button>
          )}
          <Button size="lg" block onClick={() => void save()}>
            저장
          </Button>
        </>
      }
    >
      <BigAmount id="ex-amount" value={amount} onChange={edit(setAmount)} error={tried ? amountError : null}>
        {monthLabel(month)}만
      </BigAmount>
      {legacy && <p className="pl-note">전에 적어 둔 기타 수입이에요. 받은 사람을 고르면 그 사람의 남는 돈에 더해요.</p>}
      {!took && (
        <section className="pl-block" id="ex-who">
          <h3>누가 받았나요</h3>
          <Segmented<Person | ""> label="누가 받았나요" value={person ?? ""} onChange={edit((v) => v && setPerson(v))} options={(["a", "b"] as const).map((p) => ({ value: p, label: nameOf(s, p) }))} />
          {tried && !person && (
            <p className="pl-note warn" role="alert">
              받은 사람을 골라 주세요.
            </p>
          )}
        </section>
      )}
      <Block>
        <div className="pl-open">
          <div className="field">
            <Label htmlFor="ex-name">이름</Label>
            <Input id="ex-name" className="input" value={name} onChange={(e) => edit(setName)(e.target.value)} placeholder="예: 상여금" maxLength={40} autoComplete="off" />
          </div>
        </div>
      </Block>
      {!inflow && person && (amount ?? 0) > 0 && (
        <StashFields
          person={person}
          total={amount ?? 0}
          to={to}
          onTo={(id) => {
            edit(setTo)(id);
            if (id && stash === null) setStash(amount);
          }}
          amount={stash}
          onAmount={edit(setStash)}
          error={tried ? placeError : null}
        />
      )}
      {kept && <Flow rows={flowRows(next, month, new Set([kept.id]), today)} />}
      <Left data={data} left={leftOf(next, month)} note={`${monthLabel(month)}에만 더해져요. 같이 내는 돈 비율은 ${pct} : ${100 - pct} 그대로예요.`} />
    </Sheet>
  );
}
