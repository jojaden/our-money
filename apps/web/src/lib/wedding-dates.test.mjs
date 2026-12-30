import "./testImports.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CASES } from "./check-cases.mjs";

const { weddingDates, billSplit } = await import("./wedding.ts");
const { marksIn, markDone, widgetCalendar } = await import("./calendar.ts");
const { reminders } = await import("./reminders.ts");

const D = "2025-11-20";
const item = { id: "i1", name: "예식장", group_name: "예식", confirmed: true, amount_min: 6_000_000, amount_max: 6_000_000, people: null, unit_price: null, timing: "before", source: "ours", reserve: false, note: "", sort: 0, rev: 1 };
const pay = (patch) => ({ id: "r:i1", item_id: "i1", name: "", amount: null, due_on: null, pay_kind: null, account_id: null, installment_months: 1, paid_on: null, paid_amount: null, paid_by: null, spending_id: null, sort: 9, rev: 1, ...patch });
const todo = (patch) => ({ id: "t1", title: "청첩장 고르기", owner: "joint", due_on: "2025-11-25", done_on: null, done_by: null, sort: 0, rev: 1, ...patch });
const base = CASES["보통"]().data;
const make = (patch = {}, settings = {}) => ({
  ...base,
  spendings: [],
  events: [],
  months: [],
  month_items: [],
  accounts: [],
  checks: [],
  wedding_items: [item, { ...item, id: "i2", name: "반지", confirmed: false, amount_min: 1_000_000, amount_max: 1_500_000 }],
  wedding_payments: [
    pay({ id: "p1", name: "계약금", amount: 1_000_000, due_on: "2025-11-05", pay_kind: "transfer", paid_on: "2025-11-05", paid_amount: 1_000_000, paid_by: "a", sort: 0 }),
    pay({ due_on: "2025-11-25" }),
    pay({ id: "r:i2", item_id: "i2", due_on: "2025-11-21" }),
  ],
  wedding_todos: [todo({}), todo({ id: "t2", title: "예복 입어 보기", owner: "b", due_on: "2025-11-26" }), todo({ id: "t3", title: "끝낸 일", done_on: "2025-11-10", done_by: "a" })],
  ...patch,
  settings: { ...base.settings, wedding_on: true, wedding_date: "2026-05-16", wedding_saved: null, ...settings },
});
const notes = (data, me = "a", today = D) => reminders(data, me, today, []).filter((r) => r.id.startsWith("w:") || r.id.startsWith("t:"));

test("안 낸 결제와 안 끝낸 할 일의 날짜만 놓는다", () => {
  assert.deepEqual(weddingDates(make()).map((x) => [x.date, x.owner, x.amount]), [
    ["2025-11-21", "joint", { min: 1_000_000, max: 1_500_000 }],
    ["2025-11-25", "joint", { min: 5_000_000, max: 5_000_000 }],
    ["2025-11-25", "joint", null],
    ["2025-11-26", "b", null],
  ]);
});

test("숨겼거나 031 전이면 달력·알림·위젯이 결혼 준비가 없던 때와 같다", () => {
  const none = make({ wedding_items: [], wedding_payments: [], wedding_todos: [] });
  const before = make();
  for (const t of ["wedding_items", "wedding_payments", "wedding_todos"]) before[t] = [];
  delete before.settings.wedding_on;
  for (const data of [make({}, { wedding_on: false }), before]) {
    assert.deepEqual(marksIn(data, "2025-11-01", "2025-11-30"), marksIn(none, "2025-11-01", "2025-11-30"));
    assert.deepEqual(reminders(data, "a", D, []), reminders(none, "a", D, []));
    assert.deepEqual(widgetCalendar(data, D), widgetCalendar(none, D));
  }
});

test("달력에는 금액이 하나로 정해진 것만 금액을 적고 아직 안 끝난 체크로 센다", () => {
  const data = make();
  const at = (d) => (marksIn(data, d, d).get(d) ?? []).filter((m) => m.kind === "wedding");
  assert.deepEqual(at("2025-11-25").map((m) => m.amount), [5_000_000, null]);
  assert.deepEqual(at("2025-11-21").map((m) => m.amount), [null]);
  assert.ok(at("2025-11-25").every((m) => !markDone(data, m)));
  assert.deepEqual(at("2025-11-05"), []);
});

test("폰 알림은 이름만 담고 상대 할 일은 상대에게만 간다", () => {
  const mine = notes(make());
  assert.deepEqual(mine.filter((r) => r.id.startsWith("w:")).map((r) => [r.id, r.at, r.ch, r.open]), [
    ["w:a:2025-11-21", "2025-11-20T20:00", "due", "check"],
    ["w:a:2025-11-25", "2025-11-24T20:00", "due", "check"],
  ]);
  assert.ok(mine.every((r) => !/\d[\d,만천]*원/.test(r.title + r.body)), "금액이 없다");
  assert.ok(notes(make(), "b").some((r) => r.id === "w:b:2025-11-26"));
});

test("카드값은 결혼 준비로 낸 돈이 있을 때만 나눠 적는다", () => {
  assert.equal(billSplit(500_000, 0), null);
  const text = (...x) => billSplit(...x).replaceAll("\u00a0", " ");
  assert.equal(text(1_732_100, 1_200_000), "생활 532,100원 · 결혼 준비 1,200,000원");
  assert.equal(text(1_200_000, 1_200_000), "결혼 준비 1,200,000원");
});

test("설치된 앱이 읽는 꼴과 같다 — core 시험(WeddingPayloadTest)이 같은 글을 읽는다", () => {
  const kt = readFileSync(new URL("../../../mobile/core/src/commonTest/kotlin/com/jojaden/ourmoney/core/WeddingPayloadTest.kt", import.meta.url), "utf8");
  const literal = (name) => JSON.parse(kt.match(new RegExp(`val ${name} = """([\\s\\S]*?)"""`))[1]);
  const data = make();
  assert.deepEqual(literal("reminderJson"), notes(data));
  assert.deepEqual(literal("calendarJson"), { type: "calendar", ...widgetCalendar(data, D) });
});
