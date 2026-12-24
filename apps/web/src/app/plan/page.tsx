"use client";

import { useMemo, useState } from "react";
import { CalendarClock, Calculator, ChevronDown, ChevronRight, Pencil, Download, Users } from "lucide-react";
import { Icon } from "@/components/ds/Icon";
import { ImportSheet } from "@/components/ImportSheet";
import { SimulationSheet } from "@/components/SimulationSheet";
import type { Group, MonthItem, Owner, PlanItem } from "@/lib/types";
import { GROUP_LABEL, METHOD_LABEL } from "@/lib/types";
import { blankMonth, useData } from "@/lib/store";
import { currentMonth, goalProgress, groupTotals, incomeOf, itemRows, itemsOf, lanes, monthRow, nameOf, ratioA, split, sourceFor, type PaySource } from "@/lib/calc";
import { iga, monthLabel, num } from "@/lib/format";
import { payeeOf } from "@/lib/payee";
import { FirstRun, MonthHeader } from "@/components/MonthHeader";
import { Money } from "@/components/ui";
import { afterSheet } from "@/components/ds/Layer";
import { Sheet } from "@/components/ds/Sheet";
import { EmptyState } from "@/components/ds/EmptyState";
import { SplitBar } from "@/components/SplitBar";
import { ShareCalc } from "@/components/ShareCalc";
import { GoalBar } from "@/components/GoalBar";
import { NextMonthSheet, nextMonthAsk, nextMonthKey } from "@/components/plan/NextMonthSheet";
import { useAnswered } from "@/lib/answered";
import { Arrange, Slot } from "@/components/Arrange";

/** 플랜에서 옮길 수 있는 카드와 처음 순서 (폰) */
const PLAN_CARDS = ["flow", "simulation", "income", "fixed", "living", "allowance", "saving", "goals", "import"];
import { Morph } from "@/components/Morph";
import { useMatch } from "@/lib/media";
import { IncomeSheet, ItemSheet } from "@/components/ItemSheet";
import { usePrimaryAction } from "@/components/Shell";
import { Nudges, type Nudge } from "@/components/Nudges";
import { PersonMark } from "@/components/ds/PersonMark";
import { Disclosure } from "@/components/ds/Disclosure";
import { Card } from "@/components/ds/Card";
import { ListRow } from "@/components/ds/ListRow";

export default function PlanPage() {
  const { data, month, me, today } = useData();
  const s = data.settings;
  // 아직 시작하지 않은 달도 빈 플랜을 그대로 보여 준다 (항목·월급을 처음 저장하면 그 달이 생긴다)
  const saved = monthRow(data, month);
  const m = saved ?? blankMonth(data, month);
  const [sheet, setSheet] = useState<{ open: boolean; item?: MonthItem; group?: Group }>({ open: false });
  // 추가는 화면에 하나 — 폰은 아래 원형 버튼, 데스크톱은 머리줄 버튼. 종류는 시트 첫 단계에서 고른다 (TabBar: 같은 일을 하는 버튼을 또 두지 않는다)
  usePrimaryAction("항목 추가", "add", () => setSheet({ open: true }));
  const [incomeOpen, setIncomeOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [simulationOpen, setSimulationOpen] = useState(false);
  const [nextOpen, setNextOpen] = useState(false);
  const answered = useAnswered();
  // 이 달을 만들면서 원래대로 돌아간 것 — 지난 달에는 묻지 않는다
  const ask = useMemo(() => (month >= currentMonth(s.cycle_start, today) ? nextMonthAsk(data, month) : null), [data, month, s.cycle_start, today]);
  // 폰에서 펼친 묶음 (처음엔 모두 접어 이름 몇 개만 보인다. 데스크톱은 CSS 가 늘 펼친다)
  const [unfolded, setUnfolded] = useState<Group[]>([]);
  // 고정비 카드에서 펼친 칸 (공동 · 사람마다). 처음엔 모두 접혀 있고, 누른 칸만 바로 아래로 펼쳤다 접는다 (폭과 상관없이)
  const [openOwners, setOpenOwners] = useState<Owner[]>([]);
  // 폰(한 줄 화면)에서만 세 줄 넘는 묶음을 접는다
  const narrow = useMatch("(max-width: 1023px)");

  const items = itemsOf(data, month);
  const totals = groupTotals(items);
  const income = incomeOf(m);
  const ls = lanes(s, m, items);
  const rA = ratioA(s, m, items);
  // 누가 낼지 안 정해 비율로 나뉘는 공동 항목 수 — 있으면 '월급이 나뉘는 곳' 위에 알림 카드 하나.
  // 일부러 비율대로 둘 수도 있으니 한 번 눌러 들어가면 이 기기에서 다시 띄우지 않는다 (Nudges 일회성)
  const undecided = items.filter((i) => i.payer === "joint" && !i.pair_id && !i.funded_by && i.group !== "allowance").length;
  const nudges: Nudge[] = [
    ...(ask && !answered(nextMonthKey(month))
      ? [
          {
            key: nextMonthKey(month),
            sticky: true,
            tone: "neutral" as const,
            icon: CalendarClock,
            onClick: () => setNextOpen(true),
            text: (
              <>
                <b>{monthLabel(ask.from)}에만 바꾼 것</b> {ask.items.length + ask.salary.length}건이 원래대로 돌아왔어요
              </>
            ),
          },
        ]
      : []),
    ...(undecided > 0
      ? [
          {
            key: "plan-who-pays",
            tone: "neutral" as const,
            icon: Users,
            onClick: () => setShareOpen(true),
            text: (
              <>
                <b>누가 낼지</b> 정해 볼까요? 공동 항목 {undecided}개를 비율대로 나누고 있어요
              </>
            ),
          },
        ]
      : []),
  ];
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
  const renderRow = ({ item: i, partner: p }: { item: MonthItem; partner?: MonthItem }, showOwner: boolean) => {
    const whereOf = (x: PaySource) => (x.method === "card_auto" ? accName(x.card_id) : accName(x.account_id));
    // 나눠 내면 사람마다 나가는 곳 ("현빈 급여통장 · 예진 공동 신용카드"), 아니면 방식 · 나가는 곳
    // 비율로 나누는 공동 항목에서 B 몫을 따로 정했으면 사람마다 ("현빈 급여통장 · 예진 공동 신용카드")
    const how = p
      ? [whereOf(i) ?? METHOD_LABEL[i.method], whereOf(p) ?? METHOD_LABEL[p.method]]
      : i.method_b
        ? (["a", "b"] as const).map((x) => `${nameOf(s, x)} ${whereOf(sourceFor(i, x)) ?? METHOD_LABEL[sourceFor(i, x).method]}`)
        : [METHOD_LABEL[i.method], whereOf(i)];
    // 받는 곳 (카드 자동결제는 카드사로 나가니 없다)
    const to = i.method !== "card_auto" || (p && p.method !== "card_auto") || (i.method_b && i.method_b !== "card_auto") ? payeeOf(i, data.accounts) : null;
    const owner = p ? "joint" : i.payer;
    const who = nameOf(s, owner);
    const sub = [i.due_day ? `${i.due_day}일` : null, ...how].filter(Boolean).join(" · ");
    // 공동은 두 원 모양으로 갈리고, 보조 줄에 이름이 이미 보이면 되풀이하지 않는다
    const prefix = showOwner && owner !== "joint" && !sub.includes(who) ? `${who} · ` : "";
    return (
      <ListRow
        key={i.id}
        onClick={() => setSheet({ open: true, item: i })}
        lead={<PersonMark owner={owner} size={24} label={showOwner && !prefix ? who : undefined} className="pm-box" />}
        trail={
          <div className="r">
            <Money value={p ? i.amount + p.amount : i.amount} />
            {/* 누가 낼지 정했으면 그 사람, 아니면 비율로 나눈 두 몫 (이체와 같은 원 단위 금액) */}
            {!p && i.funded_by && i.funded_by !== i.payer && <div className="s split-each">{iga(nameOf(s, i.funded_by))} 내요</div>}
            {!p && !i.funded_by && i.payer === "joint" && <div className="s split-each">각자 {num(split(i.amount, rA).a)} / {num(split(i.amount, rA).b)}</div>}
          </div>
        }
      >
        <div style={{ minWidth: 0 }}>
          <div className="t">{i.name}</div>
          <div className="s">
            {prefix}
            {sub}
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
      </ListRow>
    );
  };

  const renderGroup = (g: Group) => {
    // 나눠 내는 공동 항목은 두 사람 몫을 한 줄로
    const rows = itemRows(items.filter((i) => i.group === g));
    // 두 줄 이하는 접어도 줄어들지 않으니 그대로 둔다
    const open = rows.length <= 2 || unfolded.includes(g) || !narrow;
    const isFixed = g === "fixed";
    // 고정비는 누구 것인지별로 (공동 · 현빈 개인 · 예진 개인). 나눠 내는 공동 항목은 공동
    const ownerRows = (o: Owner) => rows.filter((r) => (r.partner ? "joint" : r.item.payer) === o);
    const ownerTotal = (o: Owner) => ownerRows(o).reduce((a, r) => a + r.item.amount + (r.partner?.amount ?? 0), 0);
    const ownerLabel = (o: Owner) => `${nameOf(s, o)}${o === "joint" ? "" : " 개인"}`;
    const toggleOwner = (o: Owner) => setOpenOwners((f) => (f.includes(o) ? f.filter((x) => x !== o) : [...f, o]));
    const preview = rows.slice(0, 3).map((r) => r.item.name).join(" · ") + (rows.length > 3 ? ` 외 ${rows.length - 3}개` : "");
    return (
      <section className="group" aria-labelledby={`g-${g}`}>
        <div className="group-head">
          <h2 id={`g-${g}`}>
            {GROUP_LABEL[g]}
          </h2>
          {/* 머리 오른쪽은 글자만 (토스 ListHeader RightText) — 추가는 카드 맨 아래 한 줄 */}
          <span className="aside">
            <Money value={totals[g]} /> · {pctOf(totals[g])}
          </span>
        </div>
        {/* 펼치기·접기: 줄이 차례로 떠오르고 상자 높이가 따라간다 (Morph). 고정비는 누구 것인지 세 줄을 누르면 그 줄 아래만 펼치고(폭과 상관없이), 나머지 묶음의 접기는 폰만 — 데스크톱은 늘 펼침 */}
        <Card as={Morph} track=":scope > *, .rows > *" follow>
          {/* 고정비는 비어 있어도 공동·사람마다 칸을 보여 준다 */}
          {rows.length === 0 && g !== "fixed" ? (
            <EmptyState title="아직 항목이 없어요" />
          ) : (
            <>
            {/* 고정비는 누구 것인지 세 줄(공동 · 현빈 · 예진)이 늘 보이고, 줄을 누르면 그 줄 바로 아래로 항목이 펼쳐진다. 다시 누르면 접힌다 */}
            {isFixed && (
              <div className="owner-parts">
                {(["joint", "a", "b"] as Owner[]).map((o) => {
                  const part = ownerRows(o);
                  const opened = openOwners.includes(o);
                  const lead = <PersonMark owner={o} size={24} className="pm-box" />;
                  const label = (
                    <div style={{ minWidth: 0 }}>
                      <div className="t">{ownerLabel(o)}</div>
                      <div className="s">{part.length ? `항목 ${part.length}개` : "없음"}</div>
                    </div>
                  );
                  const total = (
                    <div className="r">
                      <Money value={ownerTotal(o)} />
                      {part.length > 0 && <Icon icon={ChevronDown} className="owner-chev" />}
                    </div>
                  );
                  return (
                    <div className="owner-part" key={o}>
                      {part.length > 0 ? (
                        <ListRow className="owner-sum" lead={lead} trail={total} aria-expanded={opened} aria-controls={`owner-${o}`} onClick={() => toggleOwner(o)}>
                          {label}
                        </ListRow>
                      ) : (
                        <ListRow className="owner-sum" lead={lead} trail={total}>
                          {label}
                        </ListRow>
                      )}
                      {opened && part.length > 0 && (
                        <div className="rows" id={`owner-${o}`}>
                          {part.map((r) => renderRow(r, false))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {!isFixed && rows.length > 2 && (
              <Disclosure open={open} onToggle={() => setUnfolded((u) => (open ? u.filter((x) => x !== g) : [...u, g]))} clip className="plan-fold">
                {open ? `항목 ${rows.length}개` : preview}
              </Disclosure>
            )}
            {!isFixed && open && <div className="rows">{rows.map((r) => renderRow(r, true))}</div>}
            </>
          )}
        </Card>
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
          <Nudges items={nudges} />
          <section className="group" aria-labelledby="flow-h">
            <div className="group-head">
              <h2 id="flow-h">월급이 나뉘는 곳</h2>
              {/* 누가 낼지는 따로 카드를 두지 않고 여기서 시트로 연다 (토스 ListHeader RightArrow: 글자 ›) */}
              <button type="button" className="aside" onClick={() => setShareOpen(true)}>
                누가 낼지
              </button>
            </div>
            <Card>
              <SplitBar s={s} lanes={ls} items={items} rA={rA} me={me} month={month} onOpenItem={(item) => setSheet({ open: true, item })} />
            </Card>
          </section>
        </Slot>
        <Slot k="simulation">
          <Card as="button" className="import-row" type="button" onClick={() => setSimulationOpen(true)}>
            <Icon icon={Calculator} />
            <span>
              <strong>가정 계산</strong>
              <small>구매하거나 공동 분담률을 바꾸면 어떻게 달라질까요?</small>
            </span>
            <Icon icon={ChevronRight} className="chev" />
          </Card>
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
            <Card as="button" className="import-row" type="button" onClick={() => setImportOpen(true)}>
              <Icon icon={Download} />
              <span>
                <strong>다른 달에서 항목 가져오기</strong>
                <small>지운 항목을 되살리거나 예전 달 항목을 다시 넣어요</small>
              </span>
              <Icon icon={ChevronRight} className="chev" />
            </Card>
          </Slot>
        )}
        </div>

        <div className="col span-5">
        <Slot k="income">
          <section className="group" aria-labelledby="income-h">
            <div className="group-head">
              <h2 id="income-h">수입</h2>
              <button type="button" className="aside head-btn" onClick={() => setIncomeOpen(true)}>
                <Icon icon={Pencil} /> 수정
              </button>
            </div>
            <Card>
            <div className="rows">
              {(["a", "b"] as const).map((p) => (
                <ListRow
                  key={p}
                  lead={<PersonMark owner={p} size={40} />}
                  trail={
                    <div className="r">
                      <Money value={p === "a" ? m.income_a : m.income_b} />
                    </div>
                  }
                >
                  <div>
                    <div className="t">{nameOf(s, p)} 월급</div>
                    <div className="s">{accName(p === "a" ? s.salary_account_a : s.salary_account_b) ?? "월급통장 미지정"}</div>
                  </div>
                </ListRow>
              ))}
              <ListRow
                trail={
                  <div className="r">
                    <Money value={m.extra_income} />
                  </div>
                }
              >
                <div>
                  <div className="t">기타 수입</div>
                  <div className="s">{m.extra_note || "상여금·부수입 등"}</div>
                </div>
              </ListRow>
            </div>
            </Card>
          </section>
        </Slot>
        <Slot k="living">{renderGroup("living")}</Slot>
        <Slot k="allowance">{renderGroup("allowance")}</Slot>
        <Slot k="saving">{renderGroup("saving")}</Slot>
        </div>
      </Arrange>

      <Sheet open={shareOpen} onOpenChange={setShareOpen} title="누가 낼지">
        <ShareCalc
          s={s}
          m={m}
          items={items}
          onOpenItem={(item) => {
            // 이 시트를 닫은 뒤(뒤로가기 기록이 빠진 뒤) 항목 시트를 연다
            afterSheet(() => setSheet({ open: true, item }));
            setShareOpen(false);
          }}
        />
      </Sheet>
      <ItemSheet open={sheet.open} item={sheet.item} group={sheet.group} onOpenChange={(open) => setSheet((x) => ({ ...x, open }))} />
      <NextMonthSheet open={nextOpen} onOpenChange={setNextOpen} ask={ask} month={month} />
      <IncomeSheet open={incomeOpen} onOpenChange={setIncomeOpen} />
      <ImportSheet open={importOpen} onOpenChange={setImportOpen} />
      <SimulationSheet open={simulationOpen} onOpenChange={setSimulationOpen} data={data} month={m} today={today} />
    </>
  );
}

/** 플랜 항목의 기간 — " · 3월~8월", " · 12월까지", " · 3월부터" (정하지 않았으면 빈 글) */
function periodText(p: PlanItem | undefined): string {
  if (!p || (!p.start_month && !p.end_month)) return "";
  if (p.start_month && p.end_month) return ` · ${monthLabel(p.start_month)}~${monthLabel(p.end_month)}`;
  return p.end_month ? ` · ${monthLabel(p.end_month)}까지` : ` · ${monthLabel(p.start_month!)}부터`;
}
