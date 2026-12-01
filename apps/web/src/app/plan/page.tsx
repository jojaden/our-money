"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Plus, Pencil, Download } from "lucide-react";
import { ImportSheet } from "@/components/ImportSheet";
import type { Group, MonthItem, Owner, PlanItem } from "@/lib/types";
import { GROUP_LABEL, METHOD_LABEL } from "@/lib/types";
import { blankMonth, useData } from "@/lib/store";
import { goalProgress, groupTotals, incomeOf, itemRows, itemsOf, lanes, monthRow, nameOf, ratioA } from "@/lib/calc";
import { monthLabel, num } from "@/lib/format";
import { payeeOf } from "@/lib/payee";
import { FirstRun, MonthHeader } from "@/components/MonthHeader";
import { EmptyState, Money, PersonGlyph, Who } from "@/components/ui";
import { SplitBar } from "@/components/SplitBar";
import { ShareCalc } from "@/components/ShareCalc";
import { GoalBar } from "@/components/GoalBar";
import { Arrange, Slot } from "@/components/Arrange";

/** 플랜에서 옮길 수 있는 카드와 처음 순서 (폰) */
const PLAN_CARDS = ["flow", "share", "income", "fixed", "living", "allowance", "saving", "goals", "import"];
import { Morph } from "@/components/Morph";
import { useMatch } from "@/lib/media";
import { IncomeSheet, ItemSheet } from "@/components/ItemSheet";

export default function PlanPage() {
  const { data, month, me } = useData();
  const s = data.settings;
  // 아직 시작하지 않은 달도 빈 플랜을 그대로 보여 준다 (항목·월급을 처음 저장하면 그 달이 생긴다)
  const saved = monthRow(data, month);
  const m = saved ?? blankMonth(data, month);
  const [sheet, setSheet] = useState<{ open: boolean; item?: MonthItem; group?: Group; payer?: Owner }>({ open: false });
  const [incomeOpen, setIncomeOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  // 폰에서 펼친 묶음 (처음엔 모두 접어 이름 몇 개만 보인다. 데스크톱은 CSS 가 늘 펼친다)
  const [unfolded, setUnfolded] = useState<Group[]>([]);
  // 폰(한 줄 화면)에서만 세 줄 넘는 묶음을 접는다
  const narrow = useMatch("(max-width: 1023px)");

  const items = itemsOf(data, month);
  const totals = groupTotals(items);
  const income = incomeOf(m);
  const ls = lanes(s, m, items);
  const rA = ratioA(s, m, items);
  const accName = (id: string | null) => (id ? data.accounts.find((a) => a.id === id)?.name ?? "삭제된 계좌" : null);

  const pctOf = (v: number) => (income > 0 ? `${Math.round((v / income) * 100)}%` : "–");
  // 끝 금액이 있는 목표(적금·비상금)는 줄 안 막대 대신 아래 "모으는 목표" 카드로
  // 나눠 내는 공동 저축은 두 사람 몫이 한 목표라 한 번만
  const goals = itemRows(items).flatMap(({ item: i }) => {
    const plan = i.plan_item_id ? data.plan_items.find((p) => p.id === i.plan_item_id) : undefined;
    const goal = plan ? goalProgress(data, plan) : null;
    return goal ? [{ item: i, ...goal }] : [];
  });

  // 플랜 한 줄 (나눠 내는 공동 항목은 두 사람 몫이 한 줄)
  const renderRow = ({ item: i, partner: p }: { item: MonthItem; partner?: MonthItem }) => {
    const whereOf = (x: typeof i) => (x.method === "card_auto" ? accName(x.card_id) : accName(x.account_id));
    // 나눠 내면 사람마다 나가는 곳 ("현빈 급여통장 · 예진 공동 신용카드"), 아니면 방식 · 나가는 곳
    const how = p ? [whereOf(i) ?? METHOD_LABEL[i.method], whereOf(p) ?? METHOD_LABEL[p.method]] : [METHOD_LABEL[i.method], whereOf(i)];
    // 받는 곳 (카드 자동결제는 카드사로 나가니 없다)
    const to = i.method !== "card_auto" || (p && p.method !== "card_auto") ? payeeOf(i, data.accounts) : null;
    return (
      <button type="button" className="row" key={i.id} onClick={() => setSheet({ open: true, item: i })}>
        <Who owner={p ? "joint" : i.payer} s={s} size="sm" />
        <div style={{ minWidth: 0 }}>
          <div className="t">{i.name}</div>
          <div className="s">
            {[i.due_day ? `${i.due_day}일` : null, ...how].filter(Boolean).join(" · ")}
            {!i.plan_item_id ? " · 이번 달만" : periodText(data.plan_items.find((x) => x.id === i.plan_item_id))}
          </div>
          {/* 받는 곳은 한 줄 따로 (앞줄에 붙이면 폰에서 잘린다) */}
          {to && <div className="s">→ {to.text}</div>}
          {/* 나눠 내면 사람마다 금액이 달라 폰에서도 한 줄 더 */}
          {p && (
            <div className="s num">
              {nameOf(s, i.payer)} {num(i.amount)} · {nameOf(s, p.payer)} {num(p.amount)}
            </div>
          )}
        </div>
        <div className="r">
          <Money value={p ? i.amount + p.amount : i.amount} />
          {!p && i.payer === "joint" && <div className="s split-each">각자 {num(Math.round(i.amount * rA))} / {num(i.amount - Math.round(i.amount * rA))}</div>}
        </div>
      </button>
    );
  };

  const renderGroup = (g: Group) => {
    // 나눠 내는 공동 항목은 두 사람 몫을 한 줄로
    const rows = itemRows(items.filter((i) => i.group === g));
    // 두 줄 이하는 접어도 줄어들지 않으니 그대로 둔다
    const open = rows.length <= 2 || unfolded.includes(g) || !narrow;
    // 고정비는 접혀 있어도 누구 것인지별 합계가 보이게 ("공동 1,200,000 · 현빈 300,000 · 예진 200,000")
    const ownerTotal = (o: Owner) => rows.filter((r) => (r.partner ? "joint" : r.item.payer) === o).reduce((a, r) => a + r.item.amount + (r.partner?.amount ?? 0), 0);
    const preview =
      g === "fixed"
        ? (["joint", "a", "b"] as Owner[]).map((o) => `${nameOf(s, o)} ${num(ownerTotal(o))}`).join(" · ")
        : rows.slice(0, 3).map((r) => r.item.name).join(" · ") + (rows.length > 3 ? ` 외 ${rows.length - 3}개` : "");
    return (
      <section className="group" aria-labelledby={`g-${g}`}>
        <div className="group-head">
          <h2 id={`g-${g}`}>
            <span className={`dot ${g}`} aria-hidden="true" />
            {GROUP_LABEL[g]}
          </h2>
          <span className="aside head-tail">
            <span>
              <Money value={totals[g]} /> · {pctOf(totals[g])}
            </span>
            <button type="button" className="head-add" aria-label={`${GROUP_LABEL[g]} 추가`} onClick={() => setSheet({ open: true, group: g })}>
              <Plus aria-hidden="true" />
            </button>
          </span>
        </div>
        {/* 펼치기·접기: 줄이 차례로 떠오르고 상자 높이가 따라간다 (Morph). 접는 것은 폰만 — 데스크톱은 늘 펼침 */}
        <Morph className="card" track=":scope > *, .rows > *" follow>
          {/* 고정비는 비어 있어도 공동·사람마다 칸과 추가 버튼을 보여 준다 */}
          {rows.length === 0 && g !== "fixed" ? (
            <EmptyState title="아직 항목이 없어요" action={`${GROUP_LABEL[g]} 추가`} onAction={() => setSheet({ open: true, group: g })} />
          ) : (
            <>
            {rows.length > 2 && (
            <button
              type="button"
              className="fold-row plan-fold"
              aria-expanded={open}
              onClick={() => setUnfolded((u) => (open ? u.filter((x) => x !== g) : [...u, g]))}
            >
              <span className="fold-t">{open ? `항목 ${rows.length}개` : preview}</span>
              <span className="fold-a">
                {open ? "접기" : "펼치기"}
                <ChevronDown aria-hidden="true" />
              </span>
            </button>
            )}
            {open && (
            <div className={g === "fixed" ? "owner-parts" : "rows"}>
              {g === "fixed"
                ? // 고정비는 누구 것인지로 나눠 본다: 공동(나눠 내기 포함) · 사람마다. 칸마다 합계와 그 사람 몫 추가 버튼
                  (["joint", "a", "b"] as Owner[]).map((o) => {
                    const part = rows.filter((r) => (r.partner ? "joint" : r.item.payer) === o);
                    const total = ownerTotal(o);
                    const label = `${nameOf(s, o)}${o === "joint" ? "" : " 개인"}`;
                    return (
                      <div className="owner-part" key={o}>
                        <div className="owner-head">
                          <span className="owner-name">
                            <PersonGlyph owner={o} />
                            {label}
                            <span className="num">{part.length ? `${num(total)}원` : "없음"}</span>
                          </span>
                          <button type="button" className="owner-add" aria-label={`${label} 고정비 추가`} onClick={() => setSheet({ open: true, group: "fixed", payer: o })}>
                            <Plus aria-hidden="true" />
                          </button>
                        </div>
                        {part.length > 0 && <div className="rows">{part.map(renderRow)}</div>}
                      </div>
                    );
                  })
                : rows.map(renderRow)}
            </div>
            )}
            </>
          )}
        </Morph>
      </section>
    );
  };

  return (
    <>
      <MonthHeader name="플랜" />

      {!saved && <FirstRun inPlan />}

      {/* 폰에서는 카드를 꾹 눌러 옮긴다 */}
      <Arrange page="plan" defaults={PLAN_CARDS}>
        <div className="col span-7">
        <Slot k="flow">
          <section className="group" aria-labelledby="flow-h">
            <div className="group-head">
              <h2 id="flow-h">월급이 나뉘는 곳</h2>
              <span className="aside">
                공동비용 {Math.round(rA * 100)} : {100 - Math.round(rA * 100)}
              </span>
            </div>
            <div className="card">
              <SplitBar s={s} lanes={ls} items={items} rA={rA} me={me} month={month} onOpenItem={(item) => setSheet({ open: true, item })} />
            </div>
          </section>
        </Slot>
        <Slot k="share">
          <section className="group" aria-labelledby="share-h">
            <div className="group-head">
              <h2 id="share-h">공동비 나누기</h2>
              <span className="aside">
                {nameOf(s, "a")} {Math.round(rA * 100)} : {100 - Math.round(rA * 100)} {nameOf(s, "b")}
              </span>
            </div>
            <div className="card">
              <ShareCalc s={s} m={m} items={items} />
            </div>
          </section>
        </Slot>
        <Slot k="fixed">{renderGroup("fixed")}</Slot>
        {goals.length > 0 && (
          <Slot k="goals">
            <section className="group" aria-labelledby="goals-h">
              <div className="group-head">
                <h2 id="goals-h">모으는 목표</h2>
              </div>
              <div className="stack">
                {goals.map((g) => (
                  <GoalBar
                    key={g.item.id}
                    id={g.item.id}
                    name={g.item.name}
                    desc={[accName(g.item.account_id), `매달 ${num(g.item.amount)}원`].filter(Boolean).join(" · ")}
                    saved={g.saved}
                    target={g.target}
                    onOpen={() => setSheet({ open: true, item: g.item })}
                  />
                ))}
              </div>
            </section>
          </Slot>
        )}
        {saved && data.months.length > 1 && (
          <Slot k="import">
            <button type="button" className="card import-row" onClick={() => setImportOpen(true)}>
              <Download aria-hidden="true" />
              <span>
                <strong>다른 달에서 항목 가져오기</strong>
                <small>지운 항목을 되살리거나 예전 달 항목을 다시 넣어요</small>
              </span>
              <ChevronRight aria-hidden="true" className="chev" />
            </button>
          </Slot>
        )}
        </div>

        <div className="col span-5">
        <Slot k="income">
          <section className="group" aria-labelledby="income-h">
            <div className="group-head">
              <h2 id="income-h">수입</h2>
              <button type="button" className="aside head-btn" onClick={() => setIncomeOpen(true)}>
                <Pencil aria-hidden="true" /> 수정
              </button>
            </div>
            <div className="card">
            <div className="rows">
              {(["a", "b"] as const).map((p) => (
                <div className="row" key={p}>
                  <Who owner={p} s={s} />
                  <div>
                    <div className="t">{nameOf(s, p)} 월급</div>
                    <div className="s">{accName(p === "a" ? s.salary_account_a : s.salary_account_b) ?? "월급통장 미지정"}</div>
                  </div>
                  <div className="r">
                    <Money value={p === "a" ? m.income_a : m.income_b} />
                  </div>
                </div>
              ))}
              <div className="row no-lead">
                <div>
                  <div className="t">기타 수입</div>
                  <div className="s">{m.extra_note || "상여금·부수입 등"}</div>
                </div>
                <div className="r">
                  <Money value={m.extra_income} />
                </div>
              </div>
            </div>
            </div>
          </section>
        </Slot>
        <Slot k="living">{renderGroup("living")}</Slot>
        <Slot k="allowance">{renderGroup("allowance")}</Slot>
        <Slot k="saving">{renderGroup("saving")}</Slot>
        </div>
      </Arrange>

      <ItemSheet open={sheet.open} item={sheet.item} group={sheet.group} payer={sheet.payer} onOpenChange={(open) => setSheet((x) => ({ ...x, open }))} />
      <IncomeSheet open={incomeOpen} onOpenChange={setIncomeOpen} />
      <ImportSheet open={importOpen} onOpenChange={setImportOpen} />
    </>
  );
}

/** 플랜 항목의 기간 — " · 3월~8월", " · 12월까지", " · 3월부터" (정하지 않았으면 빈 글) */
function periodText(p: PlanItem | undefined): string {
  if (!p || (!p.start_month && !p.end_month)) return "";
  if (p.start_month && p.end_month) return ` · ${monthLabel(p.start_month)}~${monthLabel(p.end_month)}`;
  return p.end_month ? ` · ${monthLabel(p.end_month)}까지` : ` · ${monthLabel(p.start_month!)}부터`;
}
