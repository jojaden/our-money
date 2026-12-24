import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { itemsOf, likeBefore, missingFromMonth, monthOnlyChanges, startItems } = await import("./calc.ts");

const plan = (id, o = {}) => ({
  id, group: "fixed", name: id, amount: 220_000, payer: "joint", account_id: "acc", method: "account_auto", card_id: null, due_day: 20,
  sort: 0, note: "", active: true, funded_by: null, goal_amount: null, goal_start: null, created_at: "2026-10-01", ...o,
});
const row = (month, p, o = {}) => {
  const rest = { ...p };
  for (const k of ["active", "goal_amount", "goal_start", "start_month", "end_month"]) delete rest[k];
  return { ...rest, id: `${month}:${p.id}`, month, plan_item_id: p.id, paid: false, paid_at: null, paid_by: null, ...o };
};
const data = (plans, items, months = ["2026-12", "2027-01"]) => ({
  plan_items: plans, month_items: items, months: months.map((id) => ({ id, created_at: `${id}-01` })), checks: [], month_inflows: [],
});
const brief = (rows) => rows.map((i) => [i.name, i.amount, i.funded_by ?? null]);

test("1월만 바꾼 금액과 낼 사람은 2월에 원래대로", () => {
  const p = plan("관리비");
  const d = data([p], [row("2027-01", p, { amount: 310_000, funded_by: "a" })]);
  assert.deepEqual(brief(startItems(d, "2027-01", "2027-02")), [["관리비", 220_000, null]]);
});

test("1월만 쉰 적금은 계산에서 빠지고 2월에 돌아온다", () => {
  const p = plan("적금", { group: "saving" });
  const d = data([p], [row("2027-01", p, { skipped: true })]);
  assert.deepEqual(itemsOf(d, "2027-01"), []);
  const [next] = startItems(d, "2027-01", "2027-02");
  assert.equal(next.amount, 220_000);
  assert.ok(!next.skipped);
});

test("예전에 지운 항목과 끝난 항목은 되살리지 않고, 새로 만든 항목과 시작하는 항목은 넣는다", () => {
  const kept = plan("월세");
  const plans = [kept, plan("지운 것"), plan("끝난 것", { end_month: "2027-01" }), plan("끈 것", { active: false }), plan("새 것", { created_at: "2027-01-15" }), plan("2월부터", { start_month: "2027-02" })];
  const d = data(plans, [row("2027-01", kept), row("2027-01", plans[2]), row("2027-01", plans[3])]);
  assert.deepEqual(startItems(d, "2027-01", "2027-02").map((i) => i.name), ["월세", "새 것", "2월부터"]);
});

test("일회성 항목은 골랐을 때만, 그 달만 나눈 상대 몫은 넣지 않는다", () => {
  const p = plan("월세");
  const items = [
    row("2027-01", p, { payer: "a", amount: 120_000, pair_id: "pair" }),
    { ...row("2027-01", p), id: "2027-01:one-b", plan_item_id: null, payer: "b", amount: 100_000, pair_id: "pair" },
    { ...row("2027-01", p), id: "2027-01:one-gift", plan_item_id: null, name: "선물" },
  ];
  const d = data([p], items);
  assert.deepEqual(startItems(d, "2027-01", "2027-02").map((i) => i.name), ["월세"]);
  const all = startItems(d, "2027-01", "2027-02", { oneOffs: true });
  assert.deepEqual(all.map((i) => [i.name, i.payer, i.amount]), [["월세", "joint", 220_000], ["선물", "joint", 220_000]]);
});

test("바꾼 것만 묻고, 1월처럼을 고르면 그 값으로 바꾼다", () => {
  const fee = plan("관리비");
  const save = plan("적금");
  const rent = plan("월세");
  const jan = [row("2027-01", fee, { amount: 241_380, rev: 9 }), row("2027-01", save, { skipped: true }), row("2027-01", rent)];
  const base = data([fee, save, rent], jan);
  const feb = startItems(base, "2027-01", "2027-02").map((i) => ({ ...i, rev: 1 }));
  const d = { ...base, month_items: [...jan, ...feb] };
  const changes = monthOnlyChanges(d, "2027-01", "2027-02");
  assert.deepEqual(changes.map((c) => c.name), ["관리비", "적금"]);
  const { rows, drop } = likeBefore(changes[0], "2027-02");
  assert.deepEqual(rows.map((i) => [i.id, i.month, i.amount, i.rev]), [["2027-02:관리비", "2027-02", 241_380, 1]]);
  assert.deepEqual(drop, []);
  // 고른 뒤에는 다시 묻지 않는다
  const after = { ...d, month_items: d.month_items.map((i) => (i.id === rows[0].id ? rows[0] : i)) };
  assert.deepEqual(monthOnlyChanges(after, "2027-01", "2027-02").map((c) => c.name), ["적금"]);
});

test("두 폰이 동시에 만들어도 같은 줄", () => {
  const p = plan("관리비");
  const d = data([p], [row("2027-01", p, { amount: 1 })]);
  assert.deepEqual(startItems(d, "2027-01", "2027-02"), startItems(structuredClone(d), "2027-01", "2027-02"));
});

test("다른 달에서 가져오기는 그 달에 바꾼 값 그대로, 쉬는 항목도 빠진 것으로 본다", () => {
  const p = plan("관리비");
  const d = data([p], [row("2026-12", p, { amount: 310_000 }), row("2027-01", p, { skipped: true })]);
  assert.deepEqual(brief(missingFromMonth(d, "2026-12", "2027-01")), [["관리비", 310_000, null]]);
});
