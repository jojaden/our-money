"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Icon } from "./ds/Icon";
import type { Account, MonthItem, Person, Settings } from "@/lib/types";
import { useData } from "@/lib/store";
import { upsertOp, type Op } from "@/lib/repo";
import { nameOf, sourceFor, withSource } from "@/lib/calc";
import { num } from "@/lib/format";
import { AddPass } from "./AddPass";
import { SourcePicker, sourceFields, type Source } from "./ItemSheet";
import { Sheet } from "./ds/Sheet";
import { RadioGroup } from "./ds/RadioGroup";
import { Button } from "./ds/Button";

const byId = <T extends { id: string }>(rows: T[]) => [...rows].sort((x, y) => x.id.localeCompare(y.id));

/** 통장 하나 고르기 (월급통장, 카드값이 빠져나가는 통장) — 고른 것 없음이 처음 값 */
function BankChips({ id, label, banks, value, onChange, help, onAdd }: { id: string; label: string; banks: Account[]; value: string | null; onChange: (v: string) => void; help?: string; onAdd?: () => void }) {
  return (
    <div className="field">
      <span className="label" id={id}>
        {label}
      </span>
      <RadioGroup className="chips src-chips" aria-labelledby={id}>
        {banks.map((b, i) => (
          <button key={b.id} type="button" role="radio" aria-checked={value === b.id} tabIndex={value === b.id || (!value && i === 0) ? 0 : -1} className="chip" onClick={() => onChange(b.id)}>
            {b.name}
          </button>
        ))}
        {onAdd && (
          <button type="button" className="chip src-add" onClick={onAdd}>
            <Icon icon={Plus} />
            통장 넣기
          </button>
        )}
      </RadioGroup>
      {help && <p className="help">{help}</p>}
    </div>
  );
}

/**
 * 체크의 '계좌 미지정' 이체를 그 자리에서 채운다 — 이 줄에 묶인 항목마다 어디서 나가는지 고른다.
 * 고른 카드에 카드값이 빠져나가는 통장이 없으면(그래서 옮길 곳을 모르면) 그 통장도 여기서 고른다.
 * 이번 달 항목과 플랜 항목(다음 달부터), 카드를 한 번에 저장한다. 열 때마다 새 key 로 그려 그때의 값에서 시작한다.
 * person: 옮기는 사람 — 공동 항목에서 B 몫의 나가는 곳을 따로 정했으면 B 몫의 곳을 고친다 (sourceFor·withSource)
 */
export function RouteFixSheet({ open, onOpenChange, items, person }: { open: boolean; onOpenChange: (v: boolean) => void; items: MonthItem[]; person: Person }) {
  const { data, batch, toast } = useData();
  const wallet = data.accounts.filter((a) => !a.archived);
  const banks = wallet.filter((a) => a.kind === "bank").sort((x, y) => x.sort - y.sort);
  const [src, setSrc] = useState<Record<string, Source>>(() => Object.fromEntries(items.map((i) => [i.id, sourceFor(i, person)])));
  // 카드 id → 카드값이 빠져나갈 통장
  const [billing, setBilling] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(false);
  const [adding, setAdding] = useState<MonthItem | null>(null);

  const cardOf = (x: Source) => (x.method === "card_auto" && x.card_id ? wallet.find((a) => a.id === x.card_id) : undefined);
  // 옮길 곳을 모르는 까닭은 둘: 통장을 안 골랐거나(→ 항목마다 고른다), 카드의 결제 통장이 없다(→ 카드는 맞으니 카드마다 결제 통장만 묻는다)
  const pickable = items.filter((i) => !cardOf(sourceFor(i, person)));
  const billCards = new Map<string, { card: Account; names: string[] }>();
  for (const i of items) {
    const c = cardOf(src[i.id]);
    if (!c || c.billing_account_id) continue;
    const e = billCards.get(c.id) ?? { card: c, names: [] };
    e.names.push(i.name);
    billCards.set(c.id, e);
  }
  const changed = items.filter((i) => JSON.stringify(sourceFields(src[i.id])) !== JSON.stringify(sourceFields(sourceFor(i, person))));
  const cards = [...new Set(items.map((i) => cardOf(src[i.id])).filter((c): c is Account => Boolean(c && !c.billing_account_id && billing[c.id])))];
  const error = changed.length === 0 && cards.length === 0 ? "어디서 나가는지 하나 이상 골라 주세요" : null;

  const save = async () => {
    if (error) return setTried(true);
    const plans = changed.flatMap((i) => {
      const p = i.plan_item_id ? data.plan_items.find((x) => x.id === i.plan_item_id) : undefined;
      return p ? [withSource(p, person, sourceFields(src[i.id]))] : [];
    });
    // 이번 달 항목 + 다음 달부터의 플랜 항목 + 카드 결제 통장 — 하나만 저장되고 끝나지 않게 한 번에
    const ops: Op[] = [];
    if (plans.length) ops.push(upsertOp("plan_items", byId(plans)));
    if (changed.length) ops.push(upsertOp("month_items", byId(changed.map((i) => withSource(i, person, sourceFields(src[i.id]))))));
    if (cards.length) ops.push(upsertOp("accounts", byId(cards.map((c) => ({ ...c, billing_account_id: billing[c.id] })))));
    onOpenChange(false);
    if (await batch(ops)) toast(plans.length ? "저장했어요 · 다음 달부터도 적용" : "저장했어요");
  };

  // 방금 지갑에 넣은 카드·통장을 연 항목에 골라 둔다
  const added = (a: Account) => {
    if (!adding) return;
    const v: Source = a.kind === "card" ? { method: "card_auto", card_id: a.id, account_id: null } : { method: sourceFor(adding, person).method === "card_auto" ? "account_auto" : sourceFor(adding, person).method, card_id: null, account_id: a.id };
    setSrc((m) => ({ ...m, [adding.id]: v }));
  };

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        title="어디서 나가는지 정하기"
        keep={changed.length > 0 || Object.keys(billing).length > 0}
        footer={
          <Button size="lg" block onClick={() => void save()}>
            저장
          </Button>
        }
      >
        <p className="sheet-lead">정하면 옮길 통장이 나오고, 다음 달부터도 그대로 써요.</p>
        {pickable.map((i) => (
          <div className="fix-sec" key={i.id}>
            <SourcePicker
              id={`fix-${i.id}`}
              label={i.method_b ? `${i.name} · ${nameOf(data.settings, person)} 몫` : `${i.name} · ${num(i.amount)}원`}
              value={src[i.id]}
              onChange={(v) => setSrc((m) => ({ ...m, [i.id]: v }))}
              accounts={wallet}
              person={i.payer === "joint" ? person : i.payer}
              saving={i.group === "saving"}
              onAdd={() => setAdding(i)}
            />
          </div>
        ))}
        {[...billCards.values()].map(({ card, names }) => (
          <div className="fix-sec" key={card.id}>
            <BankChips
              id={`fix-bill-${card.id}`}
              label={`${card.name} 카드값은 어느 통장에서 빠져나가요?`}
              banks={banks}
              value={billing[card.id] ?? null}
              onChange={(v) => setBilling((m) => ({ ...m, [card.id]: v }))}
              help={`이 카드로 내는 ${names.join(", ")}의 돈을 그 통장으로 옮겨요.`}
            />
          </div>
        ))}
        {tried && error && (
          <p className="help error field-alone" role="alert">
            {error}
          </p>
        )}
      </Sheet>
      <AddPass open={adding !== null} onOpenChange={(v) => !v && setAdding(null)} owner={adding?.payer} onSaved={added} />
    </>
  );
}

/**
 * 월급통장을 정하지 않은 사람 — 그 사람의 옮길 돈이 모두 '계좌 미지정'에서 나간다. 월급날 카드 머리에서 그 자리로 고른다.
 * 설정 › 사람과 같은 값(그 사람 통장 중 하나)이다.
 */
export function SalaryFixSheet({ open, onOpenChange, person }: { open: boolean; onOpenChange: (v: boolean) => void; person: Person }) {
  const { data, upsert, toast } = useData();
  const s = data.settings;
  const banks = data.accounts.filter((a) => a.kind === "bank" && !a.archived && a.owner === person).sort((x, y) => x.sort - y.sort);
  const [pick, setPick] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [adding, setAdding] = useState(false);
  const key: keyof Settings = person === "a" ? "salary_account_a" : "salary_account_b";
  const name = nameOf(s, person);

  const save = async () => {
    if (!pick) return setTried(true);
    onOpenChange(false);
    if (await upsert("settings", [{ ...s, [key]: pick }])) toast(`${name} 월급통장을 정했어요`);
  };

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        title={`${name} 월급통장`}
        keep={pick !== null}
        footer={
          <Button size="lg" block onClick={() => void save()}>
            저장
          </Button>
        }
      >
        <p className="sheet-lead">정하면 월급날에 이 통장에서 옮길 돈이 나와요.</p>
        <div className="fix-sec">
          <BankChips
            id={`sal-${person}`}
            label="월급이 들어오는 통장"
            banks={banks}
            value={pick}
            onChange={setPick}
            help={banks.length ? undefined : `아직 ${name} 통장이 없어요. 통장을 넣으면 바로 골라 둬요.`}
            onAdd={() => setAdding(true)}
          />
        </div>
        {tried && !pick && (
          <p className="help error field-alone" role="alert">
            월급통장을 골라 주세요
          </p>
        )}
      </Sheet>
      <AddPass open={adding} onOpenChange={setAdding} kind="bank" owner={person} onSaved={(a) => a.kind === "bank" && a.owner === person && setPick(a.id)} />
    </>
  );
}
