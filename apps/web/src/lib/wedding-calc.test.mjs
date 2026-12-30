import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CASES, NOW } from "./check-cases.mjs";

const calc = await import("./calc.ts");
const { allowanceStatus, budgetStatus, cardBillRows, cardBills, categoryUse, livingStatus, monthProgress, settlementOf, spendingsIn, spendingsToReview, transferSteps, addMonths } = calc;

const item = (patch) => ({ id: "w1", name: "예식장", group_name: "예식", confirmed: true, amount_min: 6_000_000, amount_max: 6_000_000, people: null, unit_price: null, timing: "before", source: "ours", reserve: false, note: "", sort: 0, ...patch });
const pay = (patch) => ({
  id: "r:w1", item_id: "w1", name: "잔금", amount: null, due_on: null, pay_kind: "card", account_id: "card-joint", installment_months: 1,
  paid_on: "2025-11-10", paid_amount: 1_000_001, paid_by: "joint", spending_id: null, sort: 0, created_at: "2025-11-10T01:00:00.000Z", ...patch,
});
const wed = (d, payments, items = [item()]) => ({ ...d, wedding_items: items, wedding_payments: payments, wedding_todos: [] });
const months = (from, n) => Array.from({ length: n }, (_, i) => addMonths(from, i));
const bill = (d, m, id = "card-joint") => cardBills(d, m).find((b) => b.card.id === id);

/** 카드값 말고 가계에서 읽는 모든 숫자 */
const household = (d, m, today) => JSON.stringify({
  living: livingStatus(d, m, today), a: allowanceStatus(d, m, "a", today), b: allowanceStatus(d, m, "b", today), joint: budgetStatus(d, m, "joint", today),
  cats: categoryUse(d, m), settle: settlementOf(d, m), steps: transferSteps(d, m, today), rows: spendingsIn(d, m), review: spendingsToReview(d),
});

test("결혼 준비가 없으면 어떤 숫자도 그대로다", () => {
  for (const [name, make] of Object.entries(CASES)) {
    const { data, month = "2025-12", today = NOW } = make();
    const { wedding_items, wedding_payments, wedding_todos, ...bare } = data;
    void wedding_items; void wedding_payments; void wedding_todos;
    const empty = wed(bare, [], []);
    for (const m of [month, addMonths(month, 1)]) {
      assert.equal(household(empty, m, today), household(bare, m, today), name);
      assert.deepEqual(cardBills(empty, m), cardBills(bare, m), name);
      for (const b of cardBills(bare, m)) assert.deepEqual([b.dueWedding, b.usingWedding], [0, 0], name);
    }
  }
});

test("카드로 낸 결혼 결제는 그 카드값에만 든다", () => {
  for (const [name, make] of Object.entries(CASES)) {
    const { data, month = "2025-12", today = NOW } = make();
    const none = wed(data, []);
    const has = wed(data, [pay()]);
    assert.equal(household(has, month, today), household(none, month, today), name);
    for (const m of months("2025-10", 5)) {
      for (const b of cardBills(none, m)) {
        const now = bill(has, m, b.card.id);
        assert.equal(now.dueAmount - now.dueWedding, b.dueAmount, name);
        assert.equal(now.usingAmount - now.usingWedding, b.usingAmount, name);
      }
      assert.deepEqual(cardBillRows(has, m, bill(has, m).card), cardBillRows(none, m, bill(none, m).card));
    }
    assert.equal(months("2025-10", 5).reduce((n, m) => n + bill(has, m).dueWedding, 0), 1_000_001, name);
  }
});

test("이체·현금으로 냈거나 아직 안 낸 결제는 카드값에 들지 않는다", () => {
  const { data } = CASES["보통"]();
  const unpaid = { paid_on: null, paid_amount: null, paid_by: null };
  for (const patch of [{ pay_kind: "transfer" }, { pay_kind: "cash", account_id: null }, unpaid, { ...unpaid, due_on: "2025-12-01" }]) {
    for (const m of months("2025-10", 5)) assert.equal(bill(wed(data, [pay(patch)]), m).dueWedding, 0);
  }
});

test("할부는 다달이 나뉘고 합이 낸 금액과 같다 — 이용기간을 정한 카드도", () => {
  const { data } = CASES["보통"]();
  const cycle = { ...data, accounts: data.accounts.map((a) => (a.id === "card-joint" ? { ...a, pay_day: 14, usage_start: 18 } : a)) };
  for (const d of [data, cycle]) {
    const has = wed(d, [pay({ installment_months: 3 })]);
    const parts = months("2025-10", 8).map((m) => bill(has, m).dueWedding).filter(Boolean);
    assert.deepEqual(parts, [333_335, 333_333, 333_333]);
  }
});

test("결혼 결제만 있는 카드도 나갈 카드값으로 센다", () => {
  const { data } = CASES["기록 0건"]();
  const base = wed({ ...data, month_items: data.month_items.map((i) => ({ ...i, method: i.method === "card_auto" ? "manual" : i.method, card_id: null })) }, []);
  const has = { ...base, wedding_payments: [pay()] };
  assert.equal(bill(base, "2025-12").dueAmount, 0);
  assert.equal(bill(has, "2025-12").dueAmount, 1_000_001);
  assert.equal(monthProgress(has, "2025-12", NOW).total, monthProgress(base, "2025-12", NOW).total + 1);
});

test("가계부 기록을 옮겨도 카드값 합계는 그대로고 생활비에서 빠진다", () => {
  const { data } = CASES["보통"]();
  for (const n of [1, 3]) {
    const row = { id: "sp-w", date: "2025-12-02", amount: 1_000_001, category_id: "cat-home", pay_kind: "card", account_id: "card-joint", owner: "joint", paid_by: "a", memo: "예식장", created_at: "2025-12-02T10:00:00.000Z", installment_months: n, review: ["merchant"] };
    const before = wed({ ...data, spendings: [...data.spendings, row] }, []);
    const moved = { ...before, wedding_payments: [pay({ paid_on: row.date, paid_amount: row.amount, paid_by: "a", installment_months: n, spending_id: row.id })] };
    for (const m of months("2025-11", 7)) {
      assert.equal(bill(moved, m).dueAmount, bill(before, m).dueAmount);
      assert.equal(bill(moved, m).usingAmount, bill(before, m).usingAmount);
    }
    assert.equal(household(moved, "2025-12", NOW), household(wed(data, []), "2025-12", NOW));
  }
});

test("보관한 카드는 결혼 결제가 있어도 카드값 목록에 없다(지출과 같다)", () => {
  const { data } = CASES["보통"]();
  const d = wed({ ...data, accounts: data.accounts.map((a) => (a.id === "card-joint" ? { ...a, archived: true } : a)) }, [pay()]);
  assert.equal(bill(d, "2025-12"), undefined);
});
