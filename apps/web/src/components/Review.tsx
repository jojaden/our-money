"use client";

import { useState } from "react";
import Link from "next/link";
import { nameOf } from "@/lib/calc";
import { categoryVisual, spendingVisual } from "@/lib/categories";
import { monthDay, num } from "@/lib/format";
import { reviewAsk } from "@/lib/home";
import { canAsk, reviewedRow } from "@/lib/ledger";
import { upsertOp } from "@/lib/repo";
import { useData } from "@/lib/store";
import type { Owner, Spending } from "@/lib/types";
import { Button } from "./ds/Button";
import { afterSheet } from "./ds/Layer";
import { buttonClasses } from "./ds/logic";
import { PersonMark } from "./ds/PersonMark";
import { Sheet } from "./ds/Sheet";
import { useSheets } from "./Shell";
import { CategoryIcon, Chips, Money } from "./ui";

/** 확인할 기록 하나와 몇 건 더 있는지. 물어볼 수 있는 것은 그 자리에서, 견줘 봐야 하는 것은 목록에서 */
export function ReviewCard({ rows }: { rows: Spending[] }) {
  const { data } = useData();
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const first = rows[0];
  const name = first?.memo || "이름 없는 지출";
  return (
    <>
      {first && (
        <div className="lg-review">
          <CategoryIcon visual={spendingVisual(data, first)} />
          <div className="b">
            <p className="t">{name} <Money value={first.amount} /></p>
            <p className="s">{reviewAsk(first.review ?? [])}</p>
            {rows.length > 1 && <Link className="s" href="/ledger/all/?from=ledger&review=1">확인할 기록 {rows.length}건 모두 보기</Link>}
          </div>
          {canAsk(first) ? (
            <Button aria-label={`${name} ${num(first.amount)}원 확인`} onClick={() => { setSession((n) => n + 1); setOpen(true); }}>확인</Button>
          ) : (
            <Link className={buttonClasses({})} href="/ledger/all/?from=ledger&review=1">확인</Link>
          )}
        </div>
      )}
      <ReviewSheet key={session} rows={rows.filter(canAsk)} open={open} onOpenChange={setOpen} />
    </>
  );
}

/** 자동으로 적힌 기록에서 모르는 것만 묻는다. 끝내면 다음 기록이 나온다 */
function ReviewSheet({ rows, open, onOpenChange }: { rows: Spending[]; open: boolean; onOpenChange: (v: boolean) => void }) {
  const { toast } = useData();
  const [total] = useState(rows.length);
  // 닫히는 동안에도 마지막 내용이 남게 붙잡아 둔다
  const [last, setLast] = useState<Spending | null>(rows[0] ?? null);
  const row = rows[0] ?? last;
  if (rows[0] && rows[0] !== last) setLast(rows[0]);
  const onSaved = (left: number) => {
    if (left > 0) return;
    onOpenChange(false);
    toast(total > 1 ? `기록 ${total}건을 모두 확인했어요` : "확인했어요");
  };
  if (!row) return null;
  return <ReviewOne key={`${row.id}:${row.rev}`} row={row} left={rows.length} total={Math.max(total, rows.length)} open={open} onOpenChange={onOpenChange} onSaved={onSaved} />;
}

function ReviewOne({ row, left, total, open, onOpenChange, onSaved }: { row: Spending; left: number; total: number; open: boolean; onOpenChange: (v: boolean) => void; onSaved: (left: number) => void }) {
  const { data, me, batchResult } = useData();
  const { openSpending } = useSheets();
  const s = data.settings;
  const [owner, setOwner] = useState<Owner>(row.owner);
  const [category, setCategory] = useState(row.category_id);
  const [card, setCard] = useState(row.account_id);
  const asks = row.review ?? [];
  const cards = data.accounts.filter((a) => a.kind === "card" && !a.archived).sort((a, b) => a.sort - b.sort);
  const askCategory = owner === "joint" && (asks.includes("category") || row.owner !== "joint");
  const missing = (asks.includes("card") && row.pay_kind === "card" && !card) || (askCategory && !category);
  const save = async () => {
    const result = await batchResult([upsertOp("spendings", [reviewedRow(data, me, row, { owner, category_id: category, account_id: card })])]);
    if (result !== "rejected" && result !== "conflict") onSaved(left - 1);
  };
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={total > 1 ? `맞는지 봐 주세요 ${total - left + 1} / ${total}` : "맞는지 봐 주세요"}
      footer={<Button size="lg" block disabled={missing} onClick={save}>{left > 1 ? "맞아요, 다음" : "맞아요"}</Button>}
    >
      <div className="lg-ask-top">
        <CategoryIcon visual={spendingVisual(data, { owner, category_id: category })} />
        <div>
          <p className="t">{row.memo || "이름 없는 지출"} <Money value={row.amount} /></p>
          <p className="s">{monthDay(row.date)}</p>
        </div>
      </div>
      {asks.includes("owner") && (
        <section className="lg-ask">
          <h3>누구 돈인가요</h3>
          <div className="chips" role="group" aria-label="누구 돈인가요">
            {(["joint", "a", "b"] as Owner[]).map((o) => (
              <button key={o} type="button" className="chip" aria-pressed={owner === o} onClick={() => setOwner(o)}>
                <PersonMark owner={o} size={16} />{o === "joint" ? "공동 생활비" : `${nameOf(s, o)} 용돈`}
              </button>
            ))}
          </div>
        </section>
      )}
      {askCategory && (
        <section className="lg-ask">
          <h3>어떤 분류인가요</h3>
          <div className="chips" role="group" aria-label="어떤 분류인가요">
            {[...data.categories].sort((a, b) => a.sort - b.sort).map((c) => (
              <button key={c.id} type="button" className="chip" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>
                <CategoryIcon visual={categoryVisual(c.name)} size="sm" />{c.name}
              </button>
            ))}
          </div>
        </section>
      )}
      {asks.includes("card") && (
        <section className="lg-ask">
          <h3>어느 카드로 냈나요</h3>
          <Chips label="어느 카드로 냈나요" value={card} options={cards.map((c) => ({ value: c.id, label: c.name }))} onChange={setCard} />
        </section>
      )}
      <Button variant="plain" className="lg-fix" onClick={() => { afterSheet(() => openSpending(row)); onOpenChange(false); }}>금액이나 날짜도 고치기</Button>
    </Sheet>
  );
}
