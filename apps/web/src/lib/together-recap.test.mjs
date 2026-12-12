import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { buildDemoData } = await import("./demo-data.ts");
const { togetherMonthRecap, togetherYearRecap } = await import("./together-recap.ts");

test("공동 저축은 확인한 실제 금액과 나눠 낸 두 사람 몫을 더한다", () => {
  const data = buildDemoData("2026-12-12");
  const month = "2026-12";
  const source = data.month_items.find((item) => item.month === month && item.plan_item_id === "pi-saving");
  const confirmed = { ...source, method: "account_auto", paid: true, amount: 100_000 };
  data.month_items = [
    { ...confirmed, id: "joint", paid_amount: 80_000 },
    { ...confirmed, id: "a", payer: "a", pair_id: "pair", paid_amount: 30_000 },
    { ...confirmed, id: "b", payer: "b", pair_id: "pair", paid_amount: 40_000 },
    { ...confirmed, id: "unpaid", paid: false },
    { ...confirmed, id: "personal", payer: "a" },
  ];
  assert.equal(togetherMonthRecap(data, month).saved, 150_000);
});

test("미기록 월과 확인된 0원을 구분하고 연간에도 12개월을 표시한다", () => {
  const data = buildDemoData("2026-12-12");
  const [planned] = data.months;
  data.months = [planned, { ...planned, id: "2026-12", closed_at: "2026-12-25T00:00:00Z" }];
  data.month_items = data.month_items.filter((item) => item.month === planned.id).map((item) => ({ ...item, paid: false }));
  data.spendings = [];
  data.checks = [];
  assert.equal(togetherMonthRecap(data, planned.id).saved, null);
  assert.equal(togetherYearRecap(data, "2025").saved, null);
  const year = togetherYearRecap(data, "2026");
  assert.equal(year.recorded, 1);
  assert.equal(year.saved, 0);
  assert.equal(year.months.length, 12);
  assert.equal(year.months[11].saved, 0);
});

test("가계부 연초 경계에서 두 사람이 고른 원거래와 할부를 한 번만 세고, 각자 다른 선택도 보여 준다", () => {
  const data = buildDemoData("2026-12-12");
  const source = data.spendings[0];
  data.settings.cycle_start = 25;
  data.spendings = [
    { ...source, owner: "joint", id: "before", date: "2025-12-24", amount: 5000 },
    { ...source, owner: "joint", id: "shared", date: "2025-12-25", amount: 300_000, installment_months: 3 },
    { ...source, owner: "joint", id: "a", date: "2026-02-01", amount: 7000 },
    { ...source, owner: "joint", id: "b", date: "2026-02-02", amount: 8000 },
  ];
  const [month] = data.months;
  data.months = [
    { ...month, id: "2026-01", favorite_a: "shared", favorite_b: "shared" },
    { ...month, id: "2026-02", favorite_a: "a", favorite_b: "b" },
    { ...month, id: "2026-03", favorite_a: "shared", favorite_b: "shared" },
  ];
  const year = togetherYearRecap(data, "2026");
  assert.equal(year.months[0].period.start, "2025-12-25");
  assert.equal(year.months[0].match.amount, 300_000);
  assert.equal(year.months[1].a.id, "a");
  assert.equal(year.months[1].b.id, "b");
  assert.equal(year.months[2].match, null);
  assert.equal(year.matches, 1);
  assert.equal(year.selections, 3);
});

test("공동 목표는 확인 금액이 문턱을 넘긴 달과 해에만 들어간다", () => {
  const data = buildDemoData("2026-12-12");
  const goal = data.plan_items.find((item) => item.id === "pi-saving");
  goal.goal_amount = goal.goal_start + 100_000;
  const item = data.month_items.find((item) => item.month === "2026-12" && item.plan_item_id === goal.id);
  data.month_items = [{ ...item, method: "account_auto", paid_amount: 100_000, paid: false }];
  assert.equal(togetherYearRecap(data, "2026").goals.length, 0);
  data.month_items[0].paid = true;
  assert.deepEqual(togetherYearRecap(data, "2026").goals.map(({ id, month }) => [id, month]), [[goal.id, "2026-12"]]);
  assert.equal(togetherYearRecap(data, "2027").goals.length, 0);
});
