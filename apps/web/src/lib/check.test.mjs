import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CASES, NOW } from "./check-cases.mjs";

const { buildTasks } = await import("./tasks.ts");
const { autoWhy, checkGroups, doneText, heroLabel, isMore, sendTitle, sendWhen, sendWhy, taskHref, wantedTask } = await import("./check.ts");
const noop = async () => true;
const NAMES = ["now", "later", "theirs", "ask", "soon", "done"];

function setup(name, me = "a", notYet) {
  const c = { today: NOW, month: "2025-12", ...CASES[name]() };
  const { tasks } = buildTasks(c.data, c.month, c.today, noop, noop);
  return { ...c, tasks, g: checkGroups(tasks, me, c.today, notYet) };
}

for (const name of Object.keys(CASES)) {
  for (const me of ["a", "b"]) {
    test(`모든 할 일이 한 묶음에만 있다 — ${name}, ${me}`, () => {
      const { g, tasks, data, today } = setup(name, me);
      const all = NAMES.flatMap((k) => g[k]);
      assert.deepEqual(all.filter((t) => !isMore(t)).map((t) => t.key).sort(), tasks.map((t) => t.key).sort());
      assert.equal(g.done.length, tasks.filter((t) => t.done).length);
      for (const t of all) {
        const texts = [t.kind === "transfer" || t.kind === "settle" ? sendTitle(t, data, today) + sendWhy(t, data, true) + sendWhen(t, today).text : autoWhy(t, data, today), doneText(t, data, today)];
        for (const x of texts) assert.doesNotMatch(x, /undefined|null|NaN|  /, x);
      }
    });
  }
}

test("보낸 뒤 늘어난 금액은 차액만 보낼 것에 넣고 끝낸 줄에는 보낸 금액을 남긴다", () => {
  const { g, tasks } = setup("보낸 뒤 금액이 늘었다");
  const more = [...g.now, ...g.theirs].filter(isMore);
  assert.ok(more.length > 0);
  for (const m of more) {
    const key = m.key.slice(0, -5);
    assert.equal(m.amount + g.done.find((t) => t.key === key).amount, tasks.find((t) => t.key === key).amount);
  }
});

test("줄었거나 없어진 것은 끝낸 줄에 안내만 남긴다", () => {
  for (const name of ["보낸 뒤 금액이 줄었다", "보낸 이체가 없어졌다"]) {
    const { g } = setup(name);
    assert.equal(NAMES.flatMap((k) => g[k]).filter(isMore).length, 0, name);
    assert.ok(g.done.some((t) => t.drift), name);
  }
});

test("아직이요라고 답한 것은 곧 나갈 돈으로 내려간다", () => {
  const { g } = setup("보통");
  assert.ok(g.ask.length > 0);
  const key = g.ask[0].key;
  const after = setup("보통", "a", (k) => k === key).g;
  assert.ok(!after.ask.some((t) => t.key === key) && after.soon.some((t) => t.key === key));
});

test("월급날 전 이체는 지금 보낼 것에 넣지 않는다", () => {
  const { g, today } = setup("다음 달 미리 보기", "b");
  assert.ok(g.later.length > 0 && g.later.every((t) => t.payday > today));
  assert.ok(g.now.every((t) => t.early || t.payday <= today || t.kind === "settle"));
});

test("맨 위 금액의 이름", () => {
  assert.equal(heroLabel(setup("보통").g, "2025-12", "2025-12"), "내가 보낼 돈");
  assert.match(heroLabel(setup("보통").g, "2025-11", "2025-12"), /에 남은 돈$/);
});

test("주소가 가리키는 할 일은 id 로 찾고, 항목 id 면 그 항목이 든 이체를 찾는다", () => {
  const send = { key: "t1", transfer: { parts: [{ item: { id: "rent" } }] } };
  const list = [{ key: "x" }, send];
  assert.equal(wantedTask(list, "x").key, "x");
  assert.equal(wantedTask(list, "rent"), send);
  assert.equal(wantedTask(list, "없음"), undefined);
  assert.equal(wantedTask(list, null), undefined);
  assert.equal(taskHref("a:b&c"), "/check/?task=a%3Ab%26c");
});
