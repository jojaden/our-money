"use client";

import { useState } from "react";
import type { Person } from "@/lib/types";
import { useData } from "@/lib/store";
import { nameOf, salaryAccount } from "@/lib/calc";
import { stashAccounts } from "@/lib/plan";
import { ro } from "@/lib/format";
import { Money } from "@/components/ui";
import { AmountInput } from "@/components/ds/AmountInput";
import { Label } from "@/components/ds/Label";
import { RadioGroup } from "@/components/ds/RadioGroup";
import { Block, Pair } from "./parts";

const FIRST = 2;

/** 돈을 어디에 둘지 — 급여통장에 그대로 두거나 다른 통장으로 얼마를 옮길지 */
export function StashFields({ person, total, to, onTo, amount, onAmount, error }: { person: Person; total: number; to: string | null; onTo: (id: string | null) => void; amount: number | null; onAmount: (v: number | null) => void; error?: string | null }) {
  const { data } = useData();
  const [all, setAll] = useState(false);
  const list = stashAccounts(data, person);
  const shown = all ? list : list.filter((a, n) => n < FIRST || a.id === to);
  const home = data.accounts.find((a) => a.id === salaryAccount(data.settings, person))?.name ?? `${nameOf(data.settings, person)} 급여통장`;
  const option = (id: string | null, title: string, sub?: string) => (
    <button key={id ?? "home"} type="button" role="radio" aria-checked={to === id} tabIndex={to === id ? 0 : -1} className="pl-radio" onClick={() => onTo(id)}>
      <i aria-hidden />
      <span>
        {title}
        {sub && <small>{sub}</small>}
      </span>
    </button>
  );
  return (
    <>
      <section className="pl-block">
        <h3>어디에 둘까요</h3>
        <div className="pl-group">
          <RadioGroup aria-label="둘 곳">
            {option(null, `${home}에 두기`, "옮기지 않아요")}
            {shown.map((a) => option(a.id, `${ro(a.name)} 옮기기`))}
          </RadioGroup>
          {shown.length < list.length && (
            <Pair label="다른 통장 고르기" onClick={() => setAll(true)} open={false}>
              {list.length - shown.length}개
            </Pair>
          )}
        </div>
      </section>
      {to && (
        <Block>
          <div className="pl-open">
            <div className="field">
              <Label htmlFor="stash-amount">옮길 돈</Label>
              <AmountInput id="stash-amount" value={amount} onChange={onAmount} error={error ? "stash-amount-err" : undefined} />
              {error && (
                <p className="help error" id="stash-amount-err">
                  {error}
                </p>
              )}
            </div>
          </div>
          <Pair label={`${home}에 남는 돈`}>
            <Money value={Math.max(0, total - (amount ?? 0))} />
          </Pair>
        </Block>
      )}
    </>
  );
}

/** 옮길 돈이 있는 돈보다 크지 않은가 */
export function stashError(to: string | null, amount: number | null, total: number): string | null {
  if (!to) return null;
  if (!amount) return "옮길 금액을 적어 주세요.";
  return amount > total ? "가진 돈보다 많아요." : null;
}
