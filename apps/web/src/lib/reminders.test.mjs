import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { reminders } = await import("./reminders.ts");
const { buildTasks } = await import("./tasks.ts");
const { buildDemoData } = await import("./demo-data.ts");
const { addMonths, currentMonth } = await import("./calc.ts");
const noop = async () => true;
const D = "2026-12-28";
/** 살림만 보는 시험에서 결혼 준비 알림을 뺀다 */
const plain = (data) => ({ ...data, settings: { ...data.settings, wedding_on: false } });

const run = (data, today = D, me = "a") => {
  const m = currentMonth(data.settings.cycle_start, today);
  return reminders(data, me, today, [0, 1, 2].map((n) => ({ month: addMonths(m, n), ...buildTasks(data, addMonths(m, n), today, noop, noop) })));
};
const event = (data, x) => ({ ...data.events[0], id: "probe", title: "비행기", start_date: "2026-12-29", end_date: null, repeat: "none", start_time: null, end_time: null, owner: "joint", todo: false, remind_days: 0, ...x });
const only = (x) => {
  const data = buildDemoData(D);
  return { ...data, events: [event(data, x)] };
};
const find = (l, id) => l.find((r) => r.id === id);

test("자동으로 나가는 고정비를 전날과 그날 알린다", () => {
  const data = buildDemoData(D);
  const l = run(data);
  const fixed = data.month_items.filter((i) => i.group === "fixed" && !i.paid && !i.skipped && i.due_day && i.payer !== "b" && !i.pair_id && i.method.endsWith("_auto"));
  const text = l.filter((r) => /^[dt]:/.test(r.id)).map((r) => r.title + r.body).join("\n");
  assert.ok(fixed.length > 0);
  assert.ok(fixed.some((i) => text.includes(i.name)), text);
});

test("직접 보내는 고정비는 체크에서 챙기므로 나갈 돈으로 또 알리지 않는다", () => {
  const data = buildDemoData(D);
  const manual = { ...data, events: [], accounts: data.accounts.filter((a) => a.kind !== "card"), month_items: data.month_items.map((i) => (i.group === "fixed" ? { ...i, method: "manual" } : i)).filter((i) => i.group === "fixed") };
  assert.deepEqual(run(plain(manual)).filter((r) => /^[dt]:/.test(r.id)), []);
});

test("낸 고정비는 알리지 않는다", () => {
  const data = buildDemoData(D);
  const paid = { ...data, events: [], accounts: data.accounts.filter((a) => a.kind !== "card"), month_items: data.month_items.filter((i) => i.group === "fixed").map((i) => ({ ...i, paid: true })) };
  assert.deepEqual(run(plain(paid)).filter((r) => /^[dt]:/.test(r.id)), []);
});

test("다음 달을 아직 만들지 않았어도 카드값을 알린다", () => {
  const data = buildDemoData(D);
  const months = data.months.filter((m) => (m.month ?? m.id) !== "2027-01");
  assert.equal(months.length, data.months.length - 1);
  const pick = (l) => l.filter((r) => r.id.startsWith("d:") && r.at >= "2027-01").map((r) => r.id);
  const cut = pick(run({ ...data, months, month_items: data.month_items.filter((i) => i.month !== "2027-01") }));
  assert.ok(cut.length > 0);
});

test("당일 미리 알림은 앱이 요약을 띄웠는지 보고 고르게 늘 함께 넘긴다", () => {
  for (const today of ["2026-12-28", "2026-12-29"]) {
    const l = run(only({ start_time: "19:00" }), today);
    assert.ok(find(l, "t:a:2026-12-29"));
    assert.equal(find(l, "e:probe@2026-12-29:0").at, "2026-12-29T09:00");
  }
});

test("이른 일정은 시작 한 시간 전에 알리고 요약에서 뺀다", () => {
  const l = run(only({ start_time: "07:00" }));
  assert.equal(find(l, "e:probe@2026-12-29:0").at, "2026-12-29T06:00");
  assert.equal(find(l, "t:a:2026-12-29"), undefined);
  const night = find(run(only({ start_time: "00:30" })), "e:probe@2026-12-29:0");
  assert.equal(night.at, "2026-12-28T23:30");
  assert.match(night.title, /^내일 · /);
});

test("하루 전 알림은 아침 9시 그대로", () => {
  assert.equal(find(run(only({ start_time: "07:00", start_date: "2026-12-30", remind_days: 1 })), "e:probe@2026-12-30:1").at, "2026-12-29T09:00");
});

test("예전 앱에는 요약과 겹치는 당일 알림을 빼고 넘긴다", async () => {
  const { forOldApp } = await import("./reminders.ts");
  const has = (l) => l.some((r) => r.id === "e:probe@2026-12-29:0");
  const data = only({ start_time: "19:00" });
  assert.equal(has(forOldApp(run(data, "2026-12-28"), "2026-12-28")), false);
  assert.equal(has(forOldApp(run(data, "2026-12-29"), "2026-12-29")), true);
  assert.equal(has(forOldApp(run(only({ start_time: "07:00" })), D)), true);
});
