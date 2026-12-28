import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CASES, NOW } from "./check-cases.mjs";
const { canAsk, comparableRanges, ledgerUse, lineOf, lookBack, reviewedRow, samePlace, searchSpendings, topUse } = await import("./ledger.ts");
const { addMonths, advancedRows, cardBillRows, cardBills, livingStatus, settlementOf, spendingsIn } = await import("./calc.ts");
const { buildDemoData } = await import("./demo-data.ts");

const make = (date, amount) => ({ date, amount, memo: "카페 ABC", category_id: "coffee" });
test("원거래 검색은 월과 무관하게 메모와 금액, 양쪽 날짜를 모두 반영", () => {
  const rows = [make("2025-12-31", 5000), make("2026-01-01", 5000), make("2026-01-02", 6000)];
  const query = { text: " abc ", amount: "5,000", from: "2025-12-31", to: "2026-01-01" };
  assert.deepEqual(searchSpendings(rows, query), [rows[1], rows[0]]);
  assert.equal(searchSpendings(rows, { ...query, text: "숙소" }).length, 0);
});
test("25일 기준 월의 첫 이틀만 견주고 미래 거래는 뺀다", () => {
  assert.deepEqual(comparableRanges("2026-12", 25, "2026-11-26"), {
    current: { start: "2026-11-25", last: "2026-11-26" }, previous: { start: "2026-10-25", last: "2026-10-26" },
  });
  assert.equal(comparableRanges("2027-02", 25, "2026-11-26"), null);
  const data = { ...buildDemoData("2026-11-26"), spendings: [], categories: [{ id: "coffee", name: "카페", budget: 0, sort: 0 }] };
  const joint = (date, amount) => ({ ...make(date, amount), owner: "joint" });
  const [row] = ledgerUse(data, "2026-12", "2026-11-26",
    [joint("2026-11-25", 23000), joint("2026-11-27", 50000)], [joint("2026-10-26", 9000), joint("2026-10-27", 50000)]);
  assert.deepEqual([row.name, row.spent, row.change], ["카페", 73000, 14000]);
  assert.equal(ledgerUse(data, "2026-12", "2026-11-26", [joint("2026-11-25", 1)], [])[0].change, null);
});

for (const [name, make] of Object.entries(CASES)) {
  test(`분류 줄을 더하면 그달에 쓴 돈 전부이고, 고른 줄은 아래 기록의 합과 같다 — ${name}`, () => {
    const { data, month, today } = { today: NOW, month: "2025-12", ...make() };
    const rows = spendingsIn(data, month);
    const use = ledgerUse(data, month, today, rows, spendingsIn(data, addMonths(month, -1)));
    const total = (list) => list.reduce((a, r) => a + r.amount, 0);
    assert.equal(use.reduce((a, r) => a + r.spent, 0), total(rows));
    assert.equal(use.filter((r) => r.owner === "joint").reduce((a, r) => a + r.spent, 0), livingStatus(data, month, today).spent);
    for (const r of use) assert.equal(r.spent, total(rows.filter((x) => lineOf(data, x) === r.key)), r.name);
    assert.equal(new Set(use.map((r) => r.key)).size, use.length);
  });
}

test("예산을 넘은 분류는 접지 않고, 기간이 다른 용돈은 예산과 견주지 않는다", () => {
  const rows = [5, 4, 3, 2, 1, 0].map((n) => ({ key: `${n}`, spent: n, budget: n === 1 ? 0.5 : 10 }));
  assert.deepEqual(topUse(rows).map((r) => r.key), ["5", "4", "3", "2", "1"]);
  const { data } = CASES["용돈 기간이 다르다"]();
  const use = ledgerUse(data, "2025-12", NOW, [], []);
  assert.deepEqual([use.find((r) => r.key === "b").budget, Boolean(use.find((r) => r.key === "b").note)], [0, true]);
  assert.equal(use.find((r) => r.key === "a").note, undefined);
});

test("확인한 기록은 고른 것만 바꾸고, 카드를 바꾸면 낸 사람이 카드 주인을 따른다", () => {
  const data = { accounts: [{ id: "a1", owner: "a" }, { id: "b1", owner: "b" }, { id: "j1", owner: "joint" }] };
  const x = { id: "x", rev: 3, amount: 100, owner: "joint", category_id: null, account_id: null, paid_by: "a", event_id: "e", review: ["owner", "card"] };
  assert.equal(canAsk(x), true);
  assert.equal(canAsk({ ...x, review: ["owner", "duplicate"] }), false);
  assert.equal(canAsk({ ...x, review: [] }), false);
  assert.deepEqual(reviewedRow(data, "a", x, { owner: "b", category_id: null, account_id: "b1" }), { ...x, owner: "b", account_id: "b1", paid_by: "b", event_id: null, review: [] });
  assert.deepEqual(reviewedRow(data, "a", { ...x, paid_by: "b" }, { owner: "joint", category_id: "c", account_id: null }), { ...x, category_id: "c", paid_by: "b", review: [] });
  assert.equal(reviewedRow(data, "a", { ...x, paid_by: "b" }, { owner: "joint", category_id: "c", account_id: "j1" }).paid_by, "a");
});

for (const [name, make] of Object.entries(CASES)) {
  test(`정산과 카드값을 열면 그 금액에 든 기록이 나온다 — ${name}`, () => {
    const { data, month } = { month: "2025-12", ...make() };
    const total = (list) => list.reduce((a, r) => a + r.amount, 0);
    const st = settlementOf(data, month);
    assert.equal(total(advancedRows(data, month)), st ? st.advanced.a + st.advanced.b : 0);
    // 카드로 자동결제하는 고정비를 빼면 남는 것이 모두 지출 기록이다
    const noFixed = { ...data, month_items: [] };
    for (const b of cardBills(noFixed, month)) assert.equal(total(cardBillRows(data, month, b.card)), b.dueAmount, b.card.name);
  });
}

test("돌아보기는 가장 많이 달라진 분류를 먼저, 반대로 달라진 것을 그다음에 말한다", () => {
  const data = buildDemoData(NOW);
  const rows = spendingsIn(data, "2025-12");
  const use = ledgerUse(data, "2025-12", NOW, rows, spendingsIn(data, "2025-11"));
  const b = lookBack(data, "2025-12", NOW, rows, use);
  assert.deepEqual([b.most.name, b.most.change, b.opposite.name, b.opposite.change], ["외식·배달", -242700, "교통·차량", 44300]);
  assert.deepEqual([b.peak.date, b.peak.amount, b.peak.top.memo], ["2025-12-08", 111800, "이마트"]);
  assert.deepEqual([b.often.count, b.often.amount, b.quiet, b.days], [3, 298300, 6, 23]);
  assert.deepEqual(b.saving, { planned: 2000000, sent: 1300000 });
  assert.equal(samePlace(rows, b.often.first.id).reduce((a, r) => a + r.amount, 0), b.often.amount);
  assert.deepEqual(samePlace(rows, "없음"), []);
});

for (const [name, make] of Object.entries(CASES)) {
  test(`돌아보기는 비었거나 견줄 것이 없어도 멈추지 않는다 — ${name}`, () => {
    const { data, month, today } = { today: NOW, month: "2025-12", ...make() };
    for (const m of [addMonths(month, -1), month, addMonths(month, 1)]) {
      const rows = spendingsIn(data, m);
      const b = lookBack(data, m, today, rows, []);
      assert.equal(b.most, null);
      assert.ok(b.quiet >= 0 && b.quiet <= b.days);
      assert.ok(b.saving.sent >= 0);
      if (b.peak) assert.equal(b.peak.amount, rows.filter((r) => r.date === b.peak.date).reduce((a, r) => a + r.amount, 0));
    }
  });
}
