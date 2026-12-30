"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import type { WeddingItem, WeddingTodo } from "@/lib/types";
import { useData } from "@/lib/store";
import { num } from "@/lib/format";
import { useMatch } from "@/lib/media";
import { issueOf, weddingGroups, weddingTotals, type WeddingItemView } from "@/lib/wedding";
import { Money } from "@/components/ui";
import { Morph, still } from "@/components/Morph";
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
  const [folds, setFolds] = useState<Record<string, boolean>>({});
  const [detail, setDetail] = useState(false);
  /** 방금 넣거나 묶음을 옮긴 항목 */
  const placed = useRef<string | null>(null);
  const wide = useMatch("(min-width: 1024px)");
  const [host, setHost] = useState<HTMLElement | null>(null);
  usePrimaryAction("항목 추가", "add", () => setSheet({ open: true }));

  const groups = weddingGroups(data);
  const t = weddingTotals(data);
  const saved = data.settings.wedding_saved ?? null;
  const todos = [...(data.wedding_todos ?? [])].sort((a, b) => Number(Boolean(a.done_on)) - Number(Boolean(b.done_on)) || (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999") || a.sort - b.sort);

  useEffect(() => {
    let timer = 0;
    const show = () => {
      const el = placed.current && document.querySelector(`[data-row="${CSS.escape(placed.current)}"]`);
      if (!el) return;
      // 창이 닫히는 동안에는 굴린 자리가 되돌아간다
      if (document.querySelector('[role="dialog"]')) return void (timer = window.setTimeout(show, 100));
      el.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" });
      placed.current = null;
    };
    show();
    return () => clearTimeout(timer);
  }, [folds, data]);

  const place = (i: WeddingItem) => {
    placed.current = i.id;
    setFolds((x) => ({ ...x, [i.group_name]: true }));
  };

  const needsCheck = (v: WeddingItemView) => v.lines.some((l) => issueOf(l.payment, moved.get(l.payment.spending_id ?? "")));
  const row = (v: WeddingItemView) => {
    const done = v.left.max === 0;
    return (
      <li key={v.item.id}>
        <button type="button" className={`pl-row${done ? " wd-done" : ""}`} data-row={v.item.id} onClick={() => setSheet({ open: true, item: v.item })}>
          <span className="t">
            {v.item.name} {done && <DoneMark />} {needsCheck(v) && <Tag tone="warning">확인 필요</Tag>}
          </span>
          <RangeMoney value={v.total} />
        </button>
      </li>
    );
  };

  return (
    <>
      <div className="pl-cols">
        <div className="pl-side">
          {groups.length > 0 && (
            <section className="wd-card" aria-labelledby="wd-prepare">
              <div className="wd-pad">
                <h2 id="wd-prepare" className="wd-k">
                  식 전까지 준비할 돈
                </h2>
                <p className="wd-big">
                  <RangeMoney value={t.prepare} />
                </p>
              </div>
              <button type="button" className="wd-saved" onClick={() => setSaving(true)}>
                {saved === null ? (
                  <span>모아 둔 돈을 적으면 더 모을 돈이 보여요</span>
                ) : (
                  <span>
                    {t.toSave.max > 0 ? <>더 모을 돈 <b>{rangeText(t.toSave)}</b></> : <b>준비할 돈을 다 모았어요</b>}
                  </span>
                )}
                <Icon icon={ChevronRight} size={16} />
              </button>
              <Morph track=":scope > *" follow quick>
                <button type="button" className="wd-detail" aria-expanded={detail} onClick={() => setDetail(!detail)}>
                  자세히
                  <Icon icon={ChevronDown} size={20} className="chev" />
                </button>
                {detail && (
                  <div className="wd-detail-body">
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
                    <dl className="wd-sums">
                      {saved !== null && (
                        <div>
                          <dt>모아 둔 돈</dt>
                          <dd>
                            <Money value={saved} />
                          </dd>
                        </div>
                      )}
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
                  </div>
                )}
              </Morph>
            </section>
          )}
        </div>

        <div className="pl-list">
          {groups.length === 0 && <p className="wd-card pl-empty">예식장, 예복, 반지처럼 결혼 준비에 들 돈을 넣어 주세요. 금액이 정해지지 않았으면 예상으로 적어도 돼요.</p>}
          {groups.map((g) => {
            const open = folds[g.name] ?? groups.length === 1;
            const done = g.left.max === 0;
            return (
              <Morph key={g.name} className="wd-group" track=":scope > *" follow quick>
                <h2>
                  <button type="button" className={`wd-fold${done ? " wd-done" : ""}`} aria-expanded={open} onClick={() => setFolds((x) => ({ ...x, [g.name]: !open }))}>
                    <span className="t">
                      {g.name} {done && <DoneMark />} {!open && g.items.some(needsCheck) && <Tag tone="warning">확인 필요</Tag>}
                    </span>
                    <RangeMoney value={g.total} />
                    <Icon icon={ChevronDown} size={20} className="chev" />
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
        <WeddingItemSheet open={sheet.open} item={sheet.item} todo={sheet.todo} onOpenChange={(open) => setSheet((x) => ({ ...x, open }))} onPlaced={place} />
        <SavedSheet open={saving} onOpenChange={setSaving} />
      </PlanPane.Provider>
    </>
  );
}

/** 다 낸 묶음과 항목의 이름 옆 표시 */
const DoneMark = () => (
  <>
    <Icon icon={Check} size={16} />
    <span className="sr-only">다 냈어요</span>
  </>
);
