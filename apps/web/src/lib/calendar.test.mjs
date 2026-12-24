import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
const { dayInMonth, isDay, monthGrid, rangeOf, spentByDay, weekOf } = await import("./calendar.ts");

test("달을 넘기면 같은 일자, 없는 날은 말일을 고른다", () => {
  assert.equal(dayInMonth("2026-01-31", "2026-02"), "2026-02-28");
  assert.equal(dayInMonth("2024-01-31", "2024-02"), "2024-02-29");
  assert.equal(dayInMonth("2026-02-28", "2026-03"), "2026-03-28");
  assert.equal(dayInMonth("2025-12-17", "2026-01"), "2026-01-17");
  assert.equal(dayInMonth("2026-03-31", "2026-04"), "2026-04-30");
});

test("있는 날짜만 받는다", () => {
  for (const day of ["2024-02-29", "2025-12-31"]) assert.equal(isDay(day), true);
  for (const day of ["2025-02-29", "2025-13-01", "2025-1-1", "2025-12-31T00:00", "", null]) assert.equal(isDay(day), false);
  assert.equal(rangeOf("2025-02-29", "2025-03-01"), null);
});

test("한 주는 연말을 걸쳐도 일요일부터 토요일까지 이어진다", () => {
  assert.deepEqual(weekOf("2025-12-31"), { from: "2025-12-28", to: "2026-01-03" });
  assert.deepEqual([28, 42, 35].map((n, i) => monthGrid(["2026-02", "2025-11", "2025-12"][i]).length === n), [true, true, true]);
});

// 승인한 시안의 거래 — 월급·납부 예정은 지출이 아니고, 할부는 산 날 원금만 센다
test("시안 거래의 하루·한 주·한 달 합계", () => {
  const at = (date, amount) => ({ date, amount });
  const spendings = [at("2025-12-17", 32600), at("2025-12-17", 4800), at("2025-12-14", 18200), at("2025-12-16", 24300), at("2025-12-19", 45600), at("2025-12-05", 210300), at("2026-01-02", 99000)];
  const total = (from, to) => [...spentByDay({ spendings }, from, to).values()].reduce((a, b) => a + b, 0);
  assert.equal(spentByDay({ spendings }, "2025-12-14", "2025-12-20").get("2025-12-17"), 37400);
  const week = weekOf("2025-12-17");
  assert.equal(total(week.from, week.to), 125500);
  assert.equal(total("2025-12-01", "2025-12-31"), 335800);
});
