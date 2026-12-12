import "./testImports.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
const { buildDemoData } = await import("./demo-data.ts");
const { monthReport } = await import("./report.ts");
const { spendingsToReview } = await import("./calc.ts");
const { quickRecordPayment } = await import("./categories.ts");

test("구매액과 회차별 부담, 원 단위 나머지, 미확인 원거래", () => {
  const d = buildDemoData("2026-12-12");
  const row = { ...d.spendings[0], date: "2026-12-12", amount: 300001, owner: "joint",
    pay_kind: "card", installment_months: 3, review: ["duplicate"] };
  d.spendings = [row, { ...row, id: "old", date: "2026-05-15", installment_months: 1 }];
  assert.deepEqual(spendingsToReview(d).map(x => x.id), [row.id, "old"]);
  const reports = ["2026-12", "2027-01", "2027-02", "2027-03"].map(m => monthReport(d, m));
  assert.deepEqual(reports.map(r => r.spent), [300001, 0, 0, 0]);
  assert.deepEqual(reports.map(r => r.parts.find(x => x.key === "living")?.amount ?? 0), [100001, 100000, 100000, 0]);
  assert.equal(reports[0].living.spent, 100001);
});

test("아직 내지 않은 고정비는 확정액과 분리", () => {
  const d = buildDemoData("2026-12-12");
  d.month_items = [{...d.month_items[0], month: "2026-12", group: "fixed", amount: 50000, paid: false}];
  const r = monthReport(d, "2026-12");
  assert.equal(r.pending.fixed, 50000);
  assert.ok(!r.parts.some(x => x.key === "fixed"));
});

test("빠른 기록에서 개인 대납과 공동 카드의 예산·결제자 구분", () => {
  const { accounts } = buildDemoData("2026-12-12");
  assert.deepEqual(quickRecordPayment({owner: "b", account_id: "card-b"}, accounts, "a"),
    {owner: "a", paid_by: "b", account_id: "card-b"});
  assert.deepEqual(quickRecordPayment({owner: "joint", account_id: "card-joint"}, accounts, "a"),
    {owner: "joint", paid_by: "a", account_id: "card-joint"});
});
