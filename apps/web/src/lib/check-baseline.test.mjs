import "./testImports.mjs";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { CASES, NOW } from "./check-cases.mjs";

const { allowanceStatus, categoryUse, livingStatus, monthProgress, periodOf, spendingsIn } = await import("./calc.ts");
const { buildTasks, eventTasks } = await import("./tasks.ts");

// 체크·가계부 개편(docs/design-system/check-ledger-stages.md) 전의 할 일과 합계. 화면을 바꿔도 이 값은 같아야 한다.
// 계산 규칙을 일부러 바꿨을 때만 UPDATE_BASELINE=1 로 다시 쓴다
const FILE = new URL("./check-baseline.json", import.meta.url);
const noop = async () => true;
const line = (t) => `${t.key} ${t.amount} ${t.due ?? "-"} ${t.done ? "끝" : "남음"} ${t.person}${t.drift ? ` | ${t.drift}` : ""}`;

function resultOf({ data, month, today }) {
  const p = periodOf(month, data.settings.cycle_start);
  const rows = spendingsIn(data, month);
  const total = (owner) => rows.filter((r) => r.owner === owner).reduce((sum, r) => sum + r.amount, 0);
  return {
    tasks: buildTasks(data, month, today, noop, noop).tasks.map(line),
    todos: eventTasks(data, p.start, p.last, noop).map(line),
    progress: monthProgress(data, month, today),
    spent: { joint: total("joint"), a: total("a"), b: total("b") },
    living: livingStatus(data, month, today).spent,
    allowance: ["a", "b"].map((person) => allowanceStatus(data, month, person, today).spent),
    categories: categoryUse(data, month).map((c) => `${c.name} ${c.spent}`),
  };
}

const results = Object.fromEntries(Object.entries(CASES).map(([name, make]) => [name, resultOf({ today: NOW, month: "2025-12", ...make() })]));
if (process.env.UPDATE_BASELINE) writeFileSync(FILE, `${JSON.stringify(results, null, 1)}\n`);
const saved = JSON.parse(readFileSync(FILE, "utf8"));

for (const name of Object.keys(CASES)) test(`할 일과 합계가 개편 전과 같다 — ${name}`, () => assert.deepEqual(results[name], saved[name]));
