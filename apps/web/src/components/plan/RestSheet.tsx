"use client";

import { useState } from "react";
import type { Person } from "@/lib/types";
import { useData } from "@/lib/store";
import { deleteOp, upsertOp } from "@/lib/repo";
import { nameOf } from "@/lib/calc";
import { draftOf, flowRows, leftOf, stashRow } from "@/lib/plan";
import { monthLabel, num, ro } from "@/lib/format";
import { Money } from "@/components/ui";
import { Sheet } from "@/components/ds/Sheet";
import { Button } from "@/components/ds/Button";
import { newId } from "@/components/ItemSheet";
import { Flow } from "./parts";
import { StashFields, stashError } from "./StashFields";
import { usePlanPane } from "./pane";

/** 월급날에 다 옮기고 남는 돈을 이번 달만 어디에 둘지 */
export function RestSheet({ person, onClose }: { person: Person | null; onClose: () => void }) {
  const { data, month, today, batch, toast } = useData();
  const pane = usePlanPane();
  const [shown, setShown] = useState<Person>(person ?? "a");
  const [to, setTo] = useState<string | null>(null);
  const [amount, setAmount] = useState<number | null>(null);
  const [tried, setTried] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  const open = person !== null;
  if (open !== wasOpen) {
    setWasOpen(open);
    if (person) {
      setShown(person);
      setTo(null);
      setAmount(null);
      setTried(false);
    }
  }
  const p = shown;
  const total = Math.max(0, leftOf(data, month)[p]);
  const account = data.accounts.find((a) => a.id === to);
  const error = stashError(to, amount, total);
  const row = account && amount ? stashRow(data, month, p, account, amount, "new") : null;

  const save = async () => {
    if (error) {
      setTried(true);
      requestAnimationFrame(() => document.getElementById("stash-amount")?.focus());
      return;
    }
    onClose();
    if (!account || !amount) return;
    const saved = stashRow(data, month, p, account, amount, newId("s"));
    if (!(await batch([upsertOp("month_items", [saved])]))) return;
    toast(`${monthLabel(month)}만 ${num(amount)}원을 ${ro(account.name)} 옮겨요 · 체크에 넣었어요`, () => void batch([deleteOp("month_items", [saved.id])]));
  };

  return (
    <Sheet
      {...pane}
      open={open}
      onOpenChange={(v) => !v && onClose()}
      page
      keep={Boolean(to && amount)}
      className="planpage"
      title={`${nameOf(data.settings, p)} 남는 돈`}
      footer={
        <Button size="lg" block onClick={() => void save()}>
          저장
        </Button>
      }
    >
      <div className="pl-big">
        <Money value={total} className="pl-sum" />
        <p className="s">월급날에 다 옮기고 남는 돈</p>
      </div>
      <StashFields
        person={p}
        total={total}
        to={to}
        onTo={(id) => {
          setTo(id);
          if (id && amount === null) setAmount(total);
        }}
        amount={amount}
        onAmount={setAmount}
        error={tried ? error : null}
      />
      {row && !error && <Flow rows={flowRows(draftOf(data, { items: [row] }), month, new Set([row.id]), today)} note="이번 달만 옮겨요. 다음 달에는 다시 정할 수 있어요." />}
    </Sheet>
  );
}
