import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
const { buildDemoData } = await import("./demo-data.ts");
const { livingStatus } = await import("./calc.ts");

function scenario() {
  const data = buildDemoData("2026-12-12");
  const trip = { ...data.events[0], id: "trip", owner: "joint", todo: false, start_date: "2026-12-22",
    end_date: null, repeat: "none", dday: false, amount: null, living_reserve: 300000 };
  data.events = [trip];
  const status = () => livingStatus(data, "2026-12", "2026-12-12");
  const buy = { ...data.spendings[0], id: "hotel", date: "2026-12-12", amount: 80000, event_id: "trip",
    pay_kind: "card", account_id: "card-joint", owner: "joint", installment_months: 1 };
  return { data, trip, status, buy };
}

test("예약 후 연결한 지출은 두 번 빼지 않고, 해제·취소·복구 가능", () => {
  const { data, status, trip, buy } = scenario();
  assert.equal(status().left, 804900);
  assert.equal(status().available, 504900);
  assert.equal(status().perDay, 38838);
  data.spendings.push(buy);
  assert.equal(status().reserved, 220000);
  assert.equal(status().available, 504900);
  buy.event_id = null;
  assert.equal(status().available, 424900);
  buy.event_id = trip.id;
  data.events = [];
  assert.equal(status().available, 724900);
  data.events = [trip];
  assert.equal(status().available, 504900);
});

test("할부 회차, 초과 지출, 개인 지출, 회계월 경계", () => {
  const { data, status, trip, buy } = scenario();
  data.spendings.push(buy);
  buy.installment_months = 2;
  assert.equal(status().reserved, 260000);
  buy.amount = 700000;
  assert.equal(status().reserved, 0);
  buy.owner = "a";
  assert.equal(status().reserved, 300000);
  trip.start_date = "2026-12-25";
  assert.equal(status().reserved, 0);
});
