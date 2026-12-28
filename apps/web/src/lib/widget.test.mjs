import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { widgetExtra } = await import("./widget.ts");
const { buildTasks } = await import("./tasks.ts");
const { buildDemoData } = await import("./demo-data.ts");
const { budgetStatus, currentMonth } = await import("./calc.ts");
const { checkGroups } = await import("./check.ts");
const { widgetCalendar } = await import("./calendar.ts");
const noop = async () => true;

test("위젯의 보낼 것과 돈이 체크·홈과 같다", () => {
  for (const today of ["2026-12-28", "2026-12-05", "2026-12-25"])
    for (const me of ["a", "b"]) {
      const data = buildDemoData(today);
      const month = currentMonth(data.settings.cycle_start, today);
      const { tasks } = buildTasks(data, month, today, noop, noop);
      const w = widgetExtra(data, me, today, month, tasks);
      const g = checkGroups(tasks, me, today);
      assert.equal(w.send.filter((x) => x.f === null).length, g.now.length);
      assert.equal(w.send.length, g.now.length + g.later.length);
      for (const x of w.send) assert.ok(x.t && x.t.length <= 40 && !x.t.includes("undefined"), x.t);
      const st = budgetStatus(data, month, "joint", today);
      const left = Math.round((Date.parse(w.money.joint.e) - Date.parse(today)) / 86_400_000) + 1;
      if (st.perDay !== null) assert.equal(Math.floor(w.money.joint.a / left), st.perDay);
    }
});

test("저절로 나가는 고정비만 f 로 표시한다", () => {
  const data = buildDemoData("2026-12-28");
  const auto = new Set(data.month_items.filter((i) => i.group === "fixed" && i.method.endsWith("_auto")).map((i) => i.name));
  const flagged = widgetCalendar(data, "2026-12-28").up.filter((u) => u.f);
  assert.ok(flagged.length > 0);
  for (const u of flagged) assert.ok([...auto].some((n) => u.t.startsWith(n)), u.t);
});
