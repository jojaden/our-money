"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { WeddingItem, WeddingTodo } from "@/lib/types";
import { useData } from "@/lib/store";
import { num } from "@/lib/format";
import { useMatch } from "@/lib/media";
import { issueOf, sumRange, weddingGroups, weddingTotals, type WeddingGroup, type WeddingItemView } from "@/lib/wedding";
import { Money } from "@/components/ui";
import { Morph } from "@/components/Morph";
import { usePrimaryAction } from "@/components/Shell";
import { Icon } from "@/components/ds/Icon";
import { PersonMark } from "@/components/ds/PersonMark";
import { Progress } from "@/components/ds/Progress";
import { Tag } from "@/components/ds/Tag";
import { PlanPane } from "@/components/plan/pane";
import { dayText, payerName, RangeMoney, rangeText } from "./parts";
import { SavedSheet } from "./SavedSheet";
import { WeddingItemSheet } from "./WeddingItemSheet";

/** 결혼 플랜 — 들 돈을 등록하는 곳. 내는 일은 체크가 한다 */
export function WeddingPlan() {
  const { data, today, moved } = useData();
  const [sheet, setSheet] = useState<{ open: boolean; item?: WeddingItem; todo?: WeddingTodo }>({ open: false });
  const [saving, setSaving] = useState(false);
  // 처음에는 첫 묶음만 펴 둔다
  const [folds, setFolds] = useState<Record<string, boolean>>({});
  const wide = useMatch("(min-width: 1024px)");
  const [host, setHost] = useState<HTMLElement | null>(null);
  usePrimaryAction("항목 추가", "add", () => setSheet({ open: true }));

  const groups = weddingGroups(data);
  const t = weddingTotals(data);
  const saved = data.settings.wedding_saved ?? null;
  const todos = [...(data.wedding_todos ?? [])].sort((a, b) => Number(Boolean(a.done_on)) - Number(Boolean(b.done_on)) || (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999") || a.sort - b.sort);

  const row = (v: WeddingItemView) => {
    const { item: i } = v;
    const paid = v.lines.filter((l) => l.paid);
    const next = v.lines.find((l) => !l.paid && l.payment.due_on);
    const check = v.lines.some((l) => issueOf(l.payment, moved.get(l.payment.spending_id ?? "")));
    const done = v.left.max === 0;
    const sub = done
      ? [paid.length ? `${dayText(paid[paid.length - 1].payment.paid_on!, today)}에 냈어요` : null]
      : [
          paid.length === 1 ? `${paid[0].label || "먼저"} ${num(v.paid)}원 냈어요` : paid.length > 1 ? `${paid.length}번에 ${num(v.paid)}원 냈어요` : null,
          v.paid > 0 ? `총 ${rangeText(v.total)}` : null,
          i.people && i.unit_price ? `${num(i.people)}명 × ${num(i.unit_price)}원` : null,
          i.reserve ? "쓸 일이 생기면 내요" : next ? `${dayText(next.payment.due_on!, today)}에 내요` : null,
        ];
    const text = sub.filter(Boolean).join(" · ") || (i.confirmed ? "확정" : "");
    return (
      <li key={i.id}>
        <button type="button" className={`pl-row${done ? " wd-done" : ""}`} data-row={i.id} onClick={() => setSheet({ open: true, item: i })}>
          <span className="t">
            {i.name} {check ? <Tag tone="warning">확인 필요</Tag> : !i.confirmed && !done && <Tag>예상</Tag>}
          </span>
          <RangeMoney value={done ? { min: v.paid, max: v.paid } : v.left} rest={!done && v.paid > 0} />
          {text && <span className="s">{text}</span>}
        </button>
      </li>
    );
  };

  return (
    <>
      <div className="pl-cols">
        <div className="pl-side">
          {groups.length > 0 && (
            <>
              <section className="wd-card" aria-labelledby="wd-prepare">
                <div className="wd-pad">
                  <h2 id="wd-prepare" className="wd-k">
                    식 전까지 준비할 돈
                  </h2>
                  <p className="wd-big">
                    <RangeMoney value={t.prepare} />
                  </p>
                  {t.prepare.max > 0 ? (
                    <>
                      <Progress value={t.confirmed / t.prepare.max} />
                      <p className="wd-legend">
                        <span>확정 {num(t.confirmed)}원</span>
                        <span>예상 {rangeText(t.estimated)}</span>
                      </p>
                    </>
                  ) : (
                    <p className="wd-k">식 전에 낼 돈은 모두 냈어요</p>
                  )}
                </div>
                <button type="button" className="wd-saved" onClick={() => setSaving(true)}>
                  {saved === null ? (
                    <span>모아 둔 돈을 적으면 더 모을 돈이 보여요</span>
                  ) : (
                    <span>
                      {t.toSave.max > 0 ? <>더 모을 돈 <b>{rangeText(t.toSave)}</b></> : <b>준비할 돈을 다 모았어요</b>}
                      <small>모아 둔 돈 {num(saved)}원</small>
                    </span>
                  )}
                  <Icon icon={ChevronRight} size={16} />
                </button>
              </section>
              <section className="wd-card wd-pad" aria-label="낸 돈과 낼 돈">
                <dl className="wd-sums">
                  <div>
                    <dt>지금까지 낸 돈</dt>
                    <dd>
                      <Money value={t.paid} />
                    </dd>
                  </div>
                  <div>
                    <dt>앞으로 낼 돈</dt>
                    <dd>
                      <RangeMoney value={t.left} />
                    </dd>
                  </div>
                  <div>
                    <dt>축의금으로 낼 돈</dt>
                    <dd>
                      {t.gift.max > 0 && "−"}
                      <RangeMoney value={t.gift} />
                    </dd>
                  </div>
                  <div className="sum">
                    <dt>우리 돈으로 낼 돈</dt>
                    <dd>
                      <RangeMoney value={t.ours} />
                    </dd>
                  </div>
                </dl>
              </section>
            </>
          )}
        </div>

        <div className="pl-list">
          {groups.length === 0 && <p className="wd-card pl-empty">예식장, 예복, 반지처럼 결혼 준비에 들 돈을 넣어 주세요. 금액이 정해지지 않았으면 예상으로 적어도 돼요.</p>}
          {groups.map((g, n) => {
            const open = folds[g.name] ?? n === 0;
            return (
              <Morph key={g.name} className="wd-group" track=":scope > *" follow quick>
                <h2>
                  <button type="button" className="wd-fold" aria-expanded={open} onClick={() => setFolds((x) => ({ ...x, [g.name]: !open }))}>
                    <span className="t">{g.name}</span>
                    <RangeMoney value={g.left.max > 0 ? g.left : { min: g.paid, max: g.paid }} rest={g.left.max > 0 && g.paid > 0} />
                    <Icon icon={ChevronDown} size={20} className="chev" />
                    <span className="s">{groupText(g)}</span>
                  </button>
                </h2>
                {open && (
                  <div className="pl-card">
                    <ul className="pl-list">{g.items.map(row)}</ul>
                  </div>
                )}
              </Morph>
            );
          })}

          {todos.length > 0 && (
            <section className="wd-group" aria-labelledby="wd-todos">
              <h2 id="wd-todos" className="wd-h">
                할 일
              </h2>
              <div className="pl-card">
                <ul className="pl-list">
                  {todos.map((x) => (
                    <li key={x.id}>
                      <button type="button" className={`pl-row${x.done_on ? " wd-done" : ""}`} data-row={x.id} onClick={() => setSheet({ open: true, todo: x })}>
                        <span className="t">{x.title}</span>
                        <span className="who">
                          <PersonMark owner={x.owner} size={16} />
                          {[payerName(data, x.owner), x.done_on ? "끝냈어요" : x.due_on ? `${dayText(x.due_on, today)}까지` : null].filter(Boolean).join(" · ")}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}
        </div>
        {wide && <div className="pane-host" ref={setHost} />}
      </div>

      <PlanPane.Provider value={wide ? host : null}>
        <WeddingItemSheet open={sheet.open} item={sheet.item} todo={sheet.todo} onOpenChange={(open) => setSheet((x) => ({ ...x, open }))} />
        <SavedSheet open={saving} onOpenChange={setSaving} />
      </PlanPane.Provider>
    </>
  );
}

/** 묶음 이름 아래 한 줄 — 내는 때가 모두 같으면 그것을, 아니면 확정·예상 */
function groupText(g: WeddingGroup): string {
  const all = (f: (i: WeddingItem) => boolean) => g.items.every((v) => f(v.item));
  const gift = all((i) => i.source === "gift");
  const when = all((i) => i.timing === "day") ? "식 당일에" : all((i) => i.timing === "after") ? "식이 끝나고" : null;
  const left = (confirmed: boolean) => sumRange(g.items.filter((v) => v.item.confirmed === confirmed).map((v) => v.left));
  if (g.left.max === 0) return "모두 냈어요";
  if (when) return `${when} ${gift ? "축의금으로 " : ""}내요${g.paid > 0 ? ` · ${num(g.paid)}원 냈어요` : ""}`;
  const [sure, guess] = [left(true), left(false)];
  return [sure.max > 0 && `확정 ${rangeText(sure)}`, guess.max > 0 && `예상 ${rangeText(guess)}`, g.paid > 0 && `낸 돈 ${num(g.paid)}원`].filter(Boolean).join(" · ");
}
