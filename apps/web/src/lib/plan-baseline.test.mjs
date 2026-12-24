import "./testImports.mjs";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";

const { buildDemoData } = await import("./demo-data.ts");
const { addMonths, cardBills, goalProgress, incomeOf, itemsOf, lanes, monthProgress, monthRow, settlementOf, transfersOf, transferSteps } = await import("./calc.ts");

// 플랜 개편(docs/design-system/plan-stages.md) 전의 계산 결과. 새 기능을 쓰지 않은 달은 이 값과 같아야 한다.
// 계산 규칙을 일부러 바꿨을 때만 UPDATE_BASELINE=1 로 다시 쓴다
const FILE = new URL("./plan-baseline.json", import.meta.url);

const edit = (d, ids, patch) => ({ ...d, month_items: d.month_items.map((i) => (ids.includes(i.plan_item_id) ? { ...i, ...patch } : i)) });
const settings = (d, patch) => ({ ...d, settings: { ...d.settings, ...patch } });

const CASES = {
  "정한 비율": (d) => settings(d, { ratio_a: 60 }),
  "월급 비율": (d) => settings(d, { split_mode: "income" }),
  "남는 돈 비율": (d) => settings(d, { split_mode: "residual" }),
  "남는 돈 비율 + 대신 내기": (d) => settings(edit(d, ["pi-ins-b", "pi-pension"], { funded_by: "a" }), { split_mode: "residual" }),
  "서로 대신 내기": (d) => edit(edit(d, ["pi-ins-b"], { funded_by: "a", account_id: "acc-fixed" }), ["pi-ins-a"], { funded_by: "b", account_id: "acc-fixed" }),
  "공동 항목을 한 사람이": (d) => edit(d, ["pi-rent", "pi-living"], { funded_by: "a" }),
  "직접 나누기": (d) => ({
    ...d,
    month_items: d.month_items.flatMap((i) =>
      i.plan_item_id === "pi-rent"
        ? [
            { ...i, payer: "a", amount: 700_000, pair_id: "pair-rent" },
            { ...i, id: `${i.id}-b`, payer: "b", amount: 400_000, pair_id: "pair-rent", account_id: "acc-joint" },
          ]
        : [i],
    ),
  }),
  "B 몫만 다른 카드": (d) => edit(d, ["pi-net"], { method_b: "card_auto", card_id_b: "card-b", account_id_b: null }),
  "같은 월급통장": (d) => settings(d, { salary_account_b: "acc-a-salary" }),
  "통장 미지정": (d) => settings(edit(d, ["pi-mgmt"], { account_id: null }), { salary_account_b: null }),
  "기타 수입과 부족한 달": (d) => ({ ...d, months: d.months.map((m) => ({ ...m, income_b: 1_200_000, extra_income: 800_000, extra_note: "상여금" })) }),
};

const TODAY = "2026-12-24";

function resultOf(data) {
  const cur = data.months.at(-1).id;
  return Object.fromEntries(
    [addMonths(cur, -1), cur].map((month) => {
      const m = monthRow(data, month);
      const items = itemsOf(data, month);
      const { transfers, issues } = transfersOf(data.settings, m, items, data.accounts);
      const st = settlementOf(data, month);
      // 아직 체크하지 않은 이번 달 이체는 급한 몫을 '미리 옮기기'로 떼어 할 일이 그만큼 는다 — 그것만 빼고 비교한다
      const progress = monthProgress(data, month, TODAY);
      const early = transferSteps(data, month, TODAY).filter((x) => x.kind === "move").length;
      return [
        month,
        {
          income: incomeOf(m),
          lanes: lanes(data.settings, m, items).map((l) => ({ person: l.person, byGroup: l.byGroup, jointShare: l.jointShare, left: l.left })),
          transfers: transfers.map((t) => `${t.id} ${t.amount} ${t.dueDay ?? "-"}`),
          issues: issues.map((i) => `${i.item.name} ${i.reason}`),
          progress: { ...progress, total: progress.total - early },
          settlement: st && `${st.from}>${st.to} ${st.amount}`,
          bills: cardBills(data, month).map((b) => `${b.card.id} ${b.dueAmount} ${b.usingAmount}`),
          goals: data.plan_items.filter((p) => p.goal_amount).map((p) => `${p.id} ${goalProgress(data, p, month).saved}`),
        },
      ];
    }),
  );
}

const results = Object.fromEntries(Object.entries(CASES).map(([name, make]) => [name, resultOf(make(buildDemoData(TODAY)))]));
if (process.env.UPDATE_BASELINE) writeFileSync(FILE, `${JSON.stringify(results, null, 1)}\n`);
const saved = JSON.parse(readFileSync(FILE, "utf8"));

for (const name of Object.keys(CASES)) test(`새 기능을 쓰지 않은 달은 그대로 — ${name}`, () => assert.deepEqual(results[name], saved[name]));
