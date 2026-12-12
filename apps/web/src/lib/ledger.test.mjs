import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
const { searchSpendings, spendingChanges } = await import("./ledger.ts");

const make = (date, amount) => ({ date, amount, memo: "카페 ABC", category_id: "coffee" });
test("원거래 검색은 월과 무관하게 메모와 금액, 양쪽 날짜를 모두 반영", () => {
  const rows = [make("2025-12-31", 5000), make("2026-01-01", 5000), make("2026-01-02", 6000)];
  const query = { text: " abc ", amount: "5,000", from: "2025-12-31", to: "2026-01-01" };
  assert.deepEqual(searchSpendings(rows, query), [rows[1], rows[0]]);
  assert.equal(searchSpendings(rows, { ...query, text: "숙소" }).length, 0);
});
test("25일 기준 월의 첫 이틀만 비교하고 미래 거래 제외", () => {
  const r = spendingChanges("2026-12", 25, "2026-11-26",
    [make("2026-11-25", 23000), make("2026-11-27", 50000)],
    [make("2026-10-26", 9000), make("2026-10-27", 50000)]);
  assert.equal(r.categories[0].change, 14000);
  assert.equal(r.previousRange.last, "2026-10-26");
  assert.equal(spendingChanges("2026-12", 25, "2026-11-26", [], []).hasPrevious, false);
});
