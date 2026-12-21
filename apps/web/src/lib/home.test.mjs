import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
const { buildDemoData } = await import("./demo-data.ts");
const { homeRecords } = await import("./home.ts");
const { currentMonth, periodProgress, addMonths } = await import("./calc.ts");

test("12월 17일에는 가계부 시작일에 따라 선택 월과 이전 월이 달라진다", () => {
  const today = "2026-12-17";
  const month = currentMonth(25, today);
  assert.equal(month, "2026-12");
  assert.equal(addMonths(month, -1), "2026-11");
  assert.equal(addMonths(month, 1), "2027-01");
  assert.equal(periodProgress(month, 25, today).daysLeft, 8);
  assert.equal(currentMonth(10, today), "2027-01");
  assert.equal(addMonths(currentMonth(10, today), -1), "2026-12");
});

test("오늘 산 할부는 결제자와 원금을 그대로 두고 지난달 구매의 오늘 회차는 이전 기록에 남긴다", () => {
  const today = "2026-12-17";
  const data = buildDemoData(today);
  const purchase = { ...data.spendings[0], date: today, owner: "joint", paid_by: "b", pay_kind: "card", amount: 30000, installment_months: 3 };
  data.spendings = [purchase, { ...purchase, id: "past", date: "2026-11-17" }];
  const { daily, recent } = homeRecords(data, "2026-12", today);
  assert.deepEqual(daily, [purchase]);
  assert.deepEqual(recent.map((r) => [r.id, r.date, r.amount, r.inst.no]), [["past", today, 10000, 2]]);
  assert.equal(recent[0].inst.orig, data.spendings[1]);
});

test("가계부 월이 바뀌는 날에만 오늘 기록의 위치가 바뀌고 월 최근 기록은 네 건까지 보인다", () => {
  const today = "2026-12-25";
  const data = buildDemoData(today);
  const jan = homeRecords(data, "2027-01", today);
  assert.ok(jan.current && jan.daily.length);
  assert.ok(jan.daily.every((x) => x.date === today));
  const dec = homeRecords(data, "2026-12", today);
  assert.equal(dec.current, false);
  assert.deepEqual(dec.daily, []);
  assert.equal(dec.recent.length, 4);
  assert.ok(dec.recent.every((r) => r.date < today));
});
