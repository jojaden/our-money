import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { buildDemoData } = await import("./demo-data.ts");
const { simulatePlan } = await import("./simulation.ts");
const today = "2026-12-12";

test("일시불 구매는 실제 기록과 일정 예약을 보존하고 하루 가용액을 낮춘다", () => {
  const data = buildDemoData(today);
  const month = data.months.find((row) => row.id === "2026-12");
  data.events = [{
    ...data.events[0],
    id: "trip",
    owner: "joint",
    todo: false,
    start_date: "2026-12-22",
    end_date: null,
    repeat: "none",
    dday: false,
    living_reserve: 300_000,
  }];
  const original = structuredClone(data);

  const { before, after, routes } = simulatePlan(data, month, today, 80_000, null);

  assert.equal(before.living.reserved, 300_000);
  assert.equal(after.living.reserved, 300_000);
  assert.equal(before.living.perDay, 38_838);
  assert.equal(after.living.available, 424_900);
  assert.equal(after.living.perDay, 32_684);
  assert.deepEqual(after.lanes, before.lanes);
  assert.deepEqual(routes, []);
  assert.deepEqual(data, original);
});

test("가정 분담률에 따라 각자 잔여액과 이체 경로의 증감을 비교한다", () => {
  const data = buildDemoData(today);
  const month = { ...data.months.find((row) => row.id === "2026-12"), income_a: 200_000, income_b: 200_000 };
  data.settings = { ...data.settings, split_mode: "fixed", ratio_a: 100, salary_account_a: "salary-a", salary_account_b: "salary-b" };
  data.month_items = [{
    ...data.month_items[0],
    month: month.id,
    amount: 100_000,
    group: "living",
    payer: "joint",
    funded_by: null,
    pair_id: null,
    method: "manual",
    method_b: null,
    account_id: "shared",
  }];
  const original = structuredClone(data);

  const { before, after, routes } = simulatePlan(data, month, today, 0, 0);

  assert.deepEqual(before.lanes.map((lane) => lane.left), [100_000, 200_000]);
  assert.deepEqual(after.lanes.map((lane) => lane.left), [200_000, 100_000]);
  assert.deepEqual(after.living, before.living);
  assert.deepEqual(routes.map(({ route, before, after }) => [route.from, route.to, before, after]), [
    ["salary-a", "shared", 100_000, 0],
    ["salary-b", "shared", 0, 100_000],
  ]);
  assert.deepEqual(data, original);
});
