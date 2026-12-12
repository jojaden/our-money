import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
const { buildDemoData } = await import("./demo-data.ts");
const { checkId, itemsOf, transfersOf } = await import("./calc.ts");
const { houseAchievements } = await import("./house.ts");
const { jointSpendingChoices } = await import("./together.ts");

test("공동 목표는 확인된 납입으로 목표액을 넘긴 달에 표시한다", () => {
  const data = buildDemoData("2026-12-12");
  const [previous, current] = data.months;
  const goal = data.plan_items.find((item) => item.id === "pi-saving");
  goal.goal_amount = 10_000_000;
  const payment = data.month_items.find((item) => item.month === current.id && item.plan_item_id === goal.id);
  const { transfers } = transfersOf(data.settings, current, itemsOf(data, current.id), data.accounts);
  const paymentChecks = new Set(transfers.filter((transfer) => transfer.parts.some((part) => part.item.id === payment.id))
    .map((transfer) => checkId("transfer", current.id, transfer.id)));

  assert.equal(houseAchievements(data, previous.id).goals.length, 0);
  assert.deepEqual(houseAchievements(data, current.id).goals.map(({ id }) => id), [goal.id]);

  const checks = data.checks;
  data.checks = checks.filter((check) => !paymentChecks.has(check.id));
  assert.equal(houseAchievements(data, current.id).goals.length, 0);
  data.checks = checks;
  assert.equal(houseAchievements(data, current.id).goals.length, 1);
  goal.goal_amount = 9_000_000;
  assert.equal(houseAchievements(data, previous.id).goals.length, 1);
  assert.equal(houseAchievements(data, current.id).goals.length, 0);
  goal.goal_amount = goal.goal_start;
  assert.equal(houseAchievements(data, previous.id).goals.length, 0);
});

test("두 사람의 지출 선택과 월마감이 취소되면 소품 기록에서도 빠진다", () => {
  const data = buildDemoData("2026-12-12");
  const [month] = data.months;
  const spending = jointSpendingChoices(data, month.id).options[0];
  month.favorite_a = spending.id;
  assert.equal(houseAchievements(data, month.id).spending, null);
  month.favorite_b = spending.id;
  month.closed_at = "2026-11-25T01:00:00Z";
  assert.equal(houseAchievements(data, month.id).spending?.id, spending.id);
  assert.equal(houseAchievements(data, month.id).closedAt, month.closed_at);

  data.spendings = data.spendings.filter((item) => item.id !== spending.id);
  month.closed_at = null;
  assert.deepEqual(houseAchievements(data, month.id), { goals: [], spending: null, closedAt: null });
});
