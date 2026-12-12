import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
const { buildDemoData } = await import("./demo-data.ts");
const { sharedSavingGoals, jointSpendingChoices } = await import("./together.ts");
test("각자 선택, 일치, 개인 지출로 수정, 삭제를 구별", () => {
  const d = buildDemoData("2026-12-12");
  const m = d.months.find(x => x.id === "2026-12");
  const read = () => jointSpendingChoices(d, m.id);
  const row = read().options[0];
  m.favorite_a = row.id;
  assert.equal(read().match, null);
  m.favorite_b = row.id;
  assert.equal(read().match.id, row.id);
  row.owner = "a";
  assert.equal(read().a, null);
  d.spendings = [];
  assert.equal(read().match, null);
});
test("지난달 목표에는 이후 확인한 저축을 더하지 않는다", () => {
  const d = buildDemoData("2026-12-12");
  const read = () => sharedSavingGoals(d, "2026-11");
  const original = read();
  assert.ok(original.length);
  d.month_items = d.month_items.filter(i => i.month <= "2026-11");
  assert.deepEqual(read(), original);
});
