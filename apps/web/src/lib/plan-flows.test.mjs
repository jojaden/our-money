import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { checkId, flowsOf, goalProgress, itemsOf, lanes, monthProgress, monthRow, movesOf, ratioA, transferSteps, transfersOf } = await import("./calc.ts");

// 시안과 같은 자료 (docs/design-system/plan-stages.md): 현빈 25일 360만, 예진 10일 240만, 60 : 40
const bank = (id, owner) => ({ id, name: id, kind: "bank", owner, institution: "", billing_account_id: null, pay_day: null, sort: 0, archived: false });
const ACCOUNTS = [bank("a-pay", "a"), bank("b-pay", "b"), bank("a-auto", "a"), bank("b-auto", "b"), bank("a-save", "a"), bank("b-save", "b"), bank("fixed", "joint"), bank("living", "joint"), bank("emergency", "joint")];
const LINES = [
  ["월세", "fixed", 1_100_000, "joint", "fixed", 25], ["관리비", "fixed", 241_380, "joint", "fixed", 20], ["생활비", "living", 1_000_000, "joint", "living", null],
  ["a보험", "fixed", 160_000, "a", "a-auto", 20], ["a통신", "fixed", 90_000, "a", "a-auto", 15], ["a적금", "saving", 600_000, "a", "a-save", null], ["a용돈", "allowance", 500_000, "a", "a-auto", null],
  ["b보험", "fixed", 170_000, "b", "b-auto", 20], ["b학자금", "fixed", 330_000, "b", "b-auto", 15], ["b통신", "fixed", 70_000, "b", "b-auto", 18], ["b적금", "saving", 500_000, "b", "b-save", null], ["b용돈", "allowance", 500_000, "b", "b-auto", null],
];
const PLAN = LINES.map(([name, group, amount, payer, account_id, due_day], sort) => ({ id: name, group, name, amount, payer, account_id, card_id: null, method: "manual", due_day, sort, note: "", funded_by: null, active: true, goal_amount: null, goal_start: null }));
const SETTINGS = { id: 1, name_a: "현빈", name_b: "예진", salary_a: 3_600_000, salary_b: 2_400_000, salary_account_a: "a-pay", salary_account_b: "b-pay", split_mode: "fixed", ratio_a: 60, cycle_start: 1, payday: 25, payday_a: 25, payday_b: 10, payday_next_a: true, payday_next_b: false };
const TODAY = "2026-12-24";

/** patch: { "달:이름": 바꿀 칸 } */
function make(patch = {}, o = {}) {
  const months = ["2027-01", "2027-02"];
  return {
    settings: { ...SETTINGS, ...o.settings }, accounts: ACCOUNTS, plan_items: PLAN, checks: o.checks ?? [], spendings: [], categories: [], users: [], events: [], nudges: [],
    months: months.map((id) => ({ id, income_a: 3_600_000, income_b: 2_400_000, extra_income: 0, extra_note: "", created_at: id, ...o.month })),
    month_items: months.flatMap((month) => PLAN.map((p) => ({ ...p, active: undefined, goal_amount: undefined, goal_start: undefined, id: `${month}:${p.id}`, month, plan_item_id: p.id, paid: false, paid_at: null, paid_by: null, ...patch[`${month}:${p.id}`] }))),
    month_inflows: o.inflows ?? [],
  };
}
const left = (d, month) => lanes(d.settings, monthRow(d, month), itemsOf(d, month), flowsOf(d, month)).map((l) => l.left);
const MODES = ["fixed", "income", "residual"];

test("시안의 남는 돈과 같다", () => {
  assert.deepEqual(left(make(), "2027-01"), [845_172, -106_552]);
  assert.deepEqual(left(make({ "2027-01:b보험": { funded_by: "a" } }), "2027-01"), [675_172, 63_448]);
  assert.deepEqual(left(make({ "2027-01:a통신": { funded_by: "b" }, "2027-01:b보험": { funded_by: "a" } }), "2027-01"), [765_172, -26_552]);
});

for (const split_mode of MODES) {
  test(`같은 달에 갚으면 처음부터 주인이 낸 것과 같다 — ${split_mode}`, () => {
    const o = { settings: { split_mode } };
    assert.deepEqual(left(make({ "2027-01:b학자금": { funded_by: "a", repay_in: 0 } }, o), "2027-01"), left(make({}, o), "2027-01"));
  });

  test(`다음 달에 갚으면 두 달을 합쳐 주인이 낸 것과 같고 비율은 그대로 — ${split_mode}`, () => {
    const o = { settings: { split_mode } };
    const base = make({}, o);
    const d = make({ "2027-01:b보험": { funded_by: "a", repay_in: 1 } }, o);
    const both = (x) => [0, 1].map((p) => left(x, "2027-01")[p] + left(x, "2027-02")[p]);
    assert.deepEqual(both(d), both(base));
    for (const m of ["2027-01", "2027-02"]) assert.equal(ratioA(d.settings, monthRow(d, m), itemsOf(d, m)), ratioA(base.settings, monthRow(base, m), itemsOf(base, m)));
    assert.equal(left(d, "2027-01")[1] - left(base, "2027-01")[1], 170_000);
    assert.equal(left(d, "2027-02")[1] - left(base, "2027-02")[1], -170_000);
  });
}

test("그냥 내주면 갚을 돈이 생기지 않는다", () => {
  const d = make({ "2027-01:b보험": { funded_by: "a" } });
  assert.deepEqual(movesOf(d, "2027-01"), []);
  assert.deepEqual(movesOf(d, "2027-02"), []);
});

test("갚기는 주인 월급통장에서 내준 사람 월급통장으로 — 서로 내준 것은 따로", () => {
  const d = make({ "2027-01:b보험": { funded_by: "a", repay_in: 1 }, "2027-01:a통신": { funded_by: "b", repay_in: 1 }, "2027-02:b학자금": { funded_by: "a", repay_in: 0 } });
  assert.deepEqual(movesOf(d, "2027-02").map((m) => [m.name, m.person, m.from, m.to, m.amount]), [
    ["a통신", "a", "a-pay", "b-pay", 90_000],
    ["b보험", "b", "b-pay", "a-pay", 170_000],
    ["b학자금", "b", "b-pay", "a-pay", 330_000],
  ]);
});

test("앞 달 금액을 고치거나 대신 내기를 취소하면 갚을 돈도 따라 바뀐다", () => {
  assert.equal(movesOf(make({ "2027-01:b보험": { funded_by: "a", repay_in: 1, amount: 200_000 } }), "2027-02")[0].amount, 200_000);
  assert.deepEqual(movesOf(make({ "2027-01:b보험": { funded_by: null, repay_in: 1 } }), "2027-02"), []);
  assert.deepEqual(movesOf(make({ "2027-01:b보험": { funded_by: "a", repay_in: 1, skipped: true } }), "2027-02"), []);
});

const inflow = (o) => ({ id: "in-1", month: "2027-01", person: "a", kind: "extra", amount: 800_000, name: "상여금", account_id: null, plan_item_id: null, ...o });

test("더 들어온 돈은 받은 사람의 남는 돈에만, 비율은 그대로", () => {
  for (const split_mode of MODES) {
    const o = { settings: { split_mode } };
    const [base, d] = [make({}, o), make({}, { ...o, inflows: [inflow()] })];
    const [x, y] = [left(base, "2027-01"), left(d, "2027-01")];
    assert.deepEqual([y[0] - x[0], y[1] - x[1]], [800_000, 0]);
    assert.deepEqual(left(d, "2027-02"), left(base, "2027-02"));
  }
});

test("상대가 내기·적금 쉬기·비상금으로 정확히 0원까지 채운다", () => {
  const cover = { funded_by: "a" };
  const d = make(
    { "2027-01:b보험": cover, "2027-01:b학자금": cover, "2027-01:b통신": cover, "2027-01:b적금": { skipped: true } },
    { month: { income_b: 1_200_000 }, inflows: [inflow({ person: "b", kind: "withdraw", amount: 236_552, name: "비상금", account_id: "emergency" })] },
  );
  assert.deepEqual(left(make({}, { month: { income_b: 1_200_000 } }), "2027-01"), [845_172, -1_306_552]);
  assert.deepEqual(left(d, "2027-01"), [275_172, 0]);
  assert.deepEqual(movesOf(d, "2027-01").map((m) => [m.kind, m.person, m.from, m.to, m.amount]), [["withdraw", "b", "emergency", "b-pay", 236_552]]);
});

test("꺼낸 돈은 체크한 뒤에 목표에서 줄어든다", () => {
  const f = inflow({ person: "b", kind: "withdraw", amount: 300_000, plan_item_id: "b적금" });
  const goal = { ...PLAN.find((p) => p.id === "b적금"), goal_amount: 10_000_000, goal_start: 5_000_000 };
  const check = { id: checkId("move", "2027-01", "w:in-1"), month: "2027-01", kind: "move", amount: 300_000, done_at: "", done_by: "b" };
  assert.equal(goalProgress(make({}, { inflows: [f] }), goal).saved, 5_000_000);
  assert.equal(goalProgress(make({}, { inflows: [f], checks: [check] }), goal).saved, 4_700_000);
  assert.equal(goalProgress(make({}, { inflows: [f], checks: [check] }), goal, "2026-12").saved, 5_000_000);
});

/** 예진 학자금만 월급날(1/8)보다 먼저 나간다 */
const EARLY = { "2027-01:b학자금": { due_day: 5 } };
const steps = (d, today = TODAY) => transferSteps(d, "2027-01", today).filter((x) => x.transfer.person === "b" && x.transfer.to === "b-auto").map((x) => [x.kind, x.transfer.amount, x.early]);
const checkOf = (kind, key, amount) => ({ id: checkId(kind, "2027-01", key), month: "2027-01", kind, amount, done_at: "", done_by: "b" });

test("월급보다 먼저 나가는 몫만 떼어 미리 옮긴다", () => {
  assert.deepEqual(steps(make(EARLY)), [["move", 330_000, true], ["transfer", 740_000, false]]);
  const all = transfersOf(SETTINGS, monthRow(make(EARLY), "2027-01"), itemsOf(make(EARLY), "2027-01"), ACCOUNTS).transfers.find((t) => t.to === "b-auto");
  assert.equal(all.amount, 1_070_000);
  assert.deepEqual(monthProgress(make(EARLY), "2027-01", TODAY).total, monthProgress(make(), "2027-01", TODAY).total + 1);
});

test("한 번에 체크한 이체와 지난 달은 나누지 않는다", () => {
  assert.deepEqual(steps(make(EARLY, { checks: [checkOf("transfer", "b-pay>b-auto", 1_070_000)] })), [["transfer", 1_070_000, true]]);
  assert.deepEqual(steps(make(EARLY), "2027-03-02"), [["transfer", 1_070_000, true]]);
});

test("나눠서 체크한 기록은 어느 쪽을 먼저 해도, 달이 지나도 나뉜 채로", () => {
  const e = checkOf("move", "e:b-pay>b-auto", 330_000);
  const t = checkOf("transfer", "b-pay>b-auto", 740_000);
  for (const [checks, today] of [[[e], TODAY], [[t], TODAY], [[e, t], "2027-03-02"]]) assert.deepEqual(steps(make(EARLY, { checks }), today), [["move", 330_000, true], ["transfer", 740_000, false]]);
});

const { draftOf, driftsOf, earlyDues, fillChoices, fillRows, flowRows, fundFields, isFronted, laterDrops, laterMonths, laterRows, leftOf, missingSource, onlyThisMonth, partnerChanges, stashRow, suggestedCover } = await import("./plan.ts");
const one = (d, name) => d.month_items.find((i) => i.id === `2027-01:${name}`);
const paths = (rows) => rows.map((r) => [r.date, r.from, r.to ?? r.how, r.amount]);

test("등록 화면의 '이렇게 옮겨요' — 같이 내기, 대신 내기, 늦게 받는 사람이 내주기", () => {
  assert.deepEqual(paths(flowRows(make(), "2027-01", new Set(["2027-01:월세"]), TODAY)), [
    ["2026-12-24", "a-pay", "fixed", 660_000],
    ["2027-01-08", "b-pay", "fixed", 440_000],
    ["2027-01-25", "fixed", "월세 직접 이체", 1_100_000],
  ]);
  assert.deepEqual(paths(flowRows(make({ "2027-01:b보험": { funded_by: "a" } }), "2027-01", new Set(["2027-01:b보험"]), TODAY)), [
    ["2026-12-24", "a-pay", "b-pay", 170_000],
    ["2027-01-08", "b-pay", "b-auto", 170_000],
    ["2027-01-20", "b-auto", "b보험 직접 이체", 170_000],
  ]);
  assert.deepEqual(paths(flowRows(make({ "2027-01:a통신": { funded_by: "b" } }), "2027-01", new Set(["2027-01:a통신"]), TODAY)), [
    ["2026-12-24", "a-pay", "a-auto", 90_000],
    ["2027-01-08", "b-pay", "a-pay", 90_000],
    ["2027-01-15", "a-auto", "a통신 직접 이체", 90_000],
  ]);
});

test("다음 달에 돌려받으면 갚는 날까지 보인다", () => {
  const d = make({ "2027-01:b보험": { funded_by: "a", repay_in: 1 } });
  assert.deepEqual(paths(flowRows(d, "2027-01", new Set(["2027-01:b보험"]), TODAY)).at(-1), ["2027-02-10", "b-pay", "a-pay", 170_000]);
});

test("직접 나누면 적은 몫대로 남는다", () => {
  const d = make({ "2027-01:b보험": { funded_by: "a" } });
  const rent = one(d, "월세");
  const rows = [{ ...rent, payer: "a", amount: 700_000, pair_id: "p" }, { ...rent, id: "2027-01:월세-b", payer: "b", amount: 400_000, pair_id: "p" }];
  assert.deepEqual(leftOf(draftOf(d, { items: rows }), "2027-01"), { a: 635_172, b: 103_448 });
});

test("부족한 돈 채우기 — 하나로 채워지는 가장 작은 항목을 먼저 고른다", () => {
  const d = make();
  assert.deepEqual(suggestedCover(d, "2027-01", "b"), ["2027-01:b보험"]);
  assert.deepEqual(suggestedCover(d, "2027-01", "a"), []);
  assert.deepEqual(fillChoices(d, "2027-01", "b").rest.map((i) => i.name), ["b적금"]);
  const fill = { cover: ["2027-01:b보험"], rest: [], allowance: {}, withdraw: null };
  assert.deepEqual(leftOf(draftOf(d, { items: fillRows(d, "2027-01", "b", fill) }), "2027-01"), { a: 675_172, b: 63_448 });
});

test("이미 보낸 뒤 바꾸면 차액만 — 이 변경으로 달라진 이체만 알린다", () => {
  const sent = { id: checkId("transfer", "2027-01", "a-pay>fixed"), month: "2027-01", kind: "transfer", amount: 804_828, done_at: "2026-12-24T01:00:00Z", done_by: "a" };
  const d = make({}, { checks: [sent] });
  const next = draftOf(d, { items: [{ ...one(d, "월세"), amount: 1_200_000 }] });
  assert.deepEqual(driftsOf(d, next, "2027-01", TODAY).map((x) => [x.person, x.sent, x.now]), [["a", 804_828, 864_828]]);
  assert.deepEqual(driftsOf(d, draftOf(d, { items: [{ ...one(d, "a보험"), amount: 1 }] }), "2027-01", TODAY), []);
  assert.deepEqual(leftOf(next, "2027-01"), { a: 785_172, b: -146_552 });
});

test("정할 것 — 월급보다 먼저 나가는 돈, 통장 없는 항목", () => {
  const d = make({ "2027-01:b학자금": { due_day: 5 }, "2027-01:생활비": { account_id: null } });
  assert.deepEqual(earlyDues(d, "2027-01", TODAY).map((e) => [e.item.name, e.due, e.payday, e.before, e.partnerPayday]), [["b학자금", "2027-01-05", "2027-01-08", "2026-12-10", "2026-12-24"]]);
  assert.deepEqual(missingSource(d, "2027-01").map((i) => i.name), ["생활비"]);
});

test("돌려받기는 상대의 개인 항목을 대신 낼 때만 남는다", () => {
  assert.deepEqual(fundFields({ funded_by: null, repay_in: null }, "b", "a", 1), { funded_by: "a", repay_in: 1 });
  assert.deepEqual(fundFields({ funded_by: "a", repay_in: 1 }, "b", null, 1), { funded_by: null, repay_in: null });
  assert.deepEqual(fundFields({ funded_by: "a", repay_in: 1 }, "joint", "a", 1), { funded_by: "a", repay_in: null });
  assert.deepEqual(fundFields(undefined, "b", null), {});
});

test("이번 달만 다른 항목인지", () => {
  const d = make({ "2027-01:월세": { amount: 1 } });
  assert.equal(onlyThisMonth(d, [one(d, "월세")]), true);
  assert.equal(onlyThisMonth(d, [one(d, "관리비")]), false);
});

test("상대가 바꾼 것 — 내 몫의 전후, 이미 본 것과 완료 표시는 뺀다", () => {
  const d = make();
  const h = (id, row, before, after, o = {}) => ({ id, at: `t${id}`, person: "b", table_name: "month_items", row_id: `2027-01:${row}`, op: "update", before, after, ...o });
  const rows = [
    h(5, "월세", { amount: 1_050_000 }, { amount: 1_100_000 }),
    h(4, "월세", { amount: 1_000_000 }, { amount: 1_050_000 }),
    h(3, "관리비", { paid: false }, { paid: true }),
    h(2, "생활비", { amount: 1 }, { amount: 1_000_000 }, { person: "a" }),
    h(1, "b보험", null, { name: "b보험" }, { op: "insert", at: "start" }),
    { id: 0, at: "start", person: "b", table_name: "months", row_id: "2027-01", op: "insert", before: null, after: {} },
  ];
  assert.deepEqual(partnerChanges(d, rows, "2027-01", "a", -1).map((c) => [c.name, c.op, c.mine]), [["월세", "update", [600_000, 660_000]]]);
  assert.deepEqual(partnerChanges(d, rows, "2027-01", "a", 5), []);
});

test("더 들어온 돈을 옮겨 둬도 공동비 비율은 그대로다", () => {
  for (const split_mode of MODES) {
    const o = { settings: { split_mode } };
    const base = make({ "2027-01:b보험": { funded_by: "a" } }, o);
    const to = base.accounts.find((x) => x.id === "a-save");
    const d = draftOf(base, { items: [stashRow(base, "2027-01", "a", to, 500_000, "s1")], inflows: [{ id: "in-1", month: "2027-01", person: "a", kind: "extra", amount: 800_000, name: "상여금", account_id: null, plan_item_id: null }] });
    const [was, now] = [leftOf(base, "2027-01"), leftOf(d, "2027-01")];
    assert.deepEqual([now.a - was.a, now.b - was.b], [300_000, 0]);
    if (split_mode === "fixed") assert.deepEqual(now, { a: 975_172, b: 63_448 });
    assert.equal(transferSteps(d, "2027-01", TODAY).some((t) => t.transfer.parts.some((p) => p.item.id === "2027-01:stash-s1")), true);
  }
});

test("월급이 줄어든 달을 세 가지로 정확히 0원까지 채운다", () => {
  const d = make({}, { month: { income_b: 1_200_000 } });
  const rows = fillRows(d, "2027-01", "b", { cover: ["2027-01:b보험", "2027-01:b학자금", "2027-01:b통신"], rest: ["2027-01:b적금"], allowance: {}, withdraw: null });
  const w = { id: "in-1", month: "2027-01", person: "b", kind: "withdraw", amount: 236_552, name: "비상금", account_id: "b-save", plan_item_id: null };
  assert.deepEqual(leftOf(draftOf(d, { items: rows, inflows: [w] }), "2027-01"), { a: 275_172, b: 0 });
});

test("돌려받기 — 고치고, 취소하고, 서로 내주고, 다음 달이 아직 없을 때", () => {
  const cover = { funded_by: "a", repay_in: 1 };
  const repay = (d) => movesOf(d, "2027-02").map((m) => [m.person, m.amount]);
  assert.deepEqual(repay(make({ "2027-01:b보험": cover })), [["b", 170_000]]);
  // 앞 달 금액을 고치면 갚을 돈도 따라 바뀐다
  assert.deepEqual(repay(make({ "2027-01:b보험": { ...cover, amount: 180_000 } })), [["b", 180_000]]);
  assert.deepEqual(repay(make({ "2027-01:b보험": { ...cover, funded_by: null } })), []);
  assert.deepEqual(repay(make({ "2027-01:b보험": { ...cover, skipped: true } })), []);
  // 서로 내준 돈은 상계하지 않고 각자 갚는다
  const both = make({ "2027-01:b보험": cover, "2027-01:a통신": { funded_by: "b", repay_in: 1 } });
  assert.deepEqual(repay(both).sort(), [["a", 90_000], ["b", 170_000]]);
  const base = left(make(), "2027-02");
  assert.deepEqual(left(both, "2027-02").map((v, n) => v - base[n]), [80_000, -80_000]);
  // 다음 달을 아직 만들지 않았어도 저장 전 화면에 갚는 날이 보인다
  const d = make({ "2027-01:b보험": cover });
  const early = { ...d, months: d.months.slice(0, 1), month_items: d.month_items.filter((i) => i.month === "2027-01") };
  assert.deepEqual(flowRows(early, "2027-01", new Set(["2027-01:b보험"]), TODAY).at(-1), { date: "2027-02-10", from: "b-pay", to: "a-pay", amount: 170_000 });
});

test("상대가 먼저 보내 준 돈은 지난 월급에서 옮기지 않는다", () => {
  const steps = (patch) => transferSteps(make({ "2027-01:b학자금": { due_day: 5, ...patch } }), "2027-01", TODAY).filter((t) => t.early).map(isFronted);
  assert.deepEqual(steps({}), [false]);
  assert.deepEqual(steps({ funded_by: "a", repay_in: 0 }).includes(false), false);
});

test("미리 옮긴 뒤 나머지 항목이 빠져도 같은 돈을 다시 보내라고 하지 않는다", () => {
  const id = "m:2027-01:e:b-pay>b-auto";
  const checks = [{ id, month: "2027-01", kind: "move", amount: 70_000, done_at: "x", done_by: "b" }];
  const d = make({ "2027-01:b통신": { due_day: 5 }, "2027-01:b보험": { skipped: true }, "2027-01:b학자금": { skipped: true }, "2027-01:b용돈": { skipped: true } }, { checks });
  assert.deepEqual(transferSteps(d, "2027-01", TODAY).filter((t) => t.transfer.to === "b-auto").map((t) => [t.id, t.transfer.amount]), [[id, 70_000]]);
});

test("같은 월급통장이면 갚는 이체가 없고, 달을 건너뛰어도 갚을 돈이 사라지지 않는다", () => {
  const cover = { "2027-01:b보험": { funded_by: "a", repay_in: 1 } };
  assert.deepEqual(movesOf(make(cover, { settings: { salary_account_b: "a-pay" } }), "2027-02"), []);
  const d = make(cover);
  const gap = { ...d, months: d.months.map((m) => (m.id === "2027-02" ? { ...m, id: "2027-03" } : m)), month_items: d.month_items.map((i) => (i.month === "2027-02" ? { ...i, month: "2027-03", id: i.id.replace("-02", "-03") } : i)) };
  assert.deepEqual(movesOf(gap, "2027-03").map((m) => m.amount), [170_000]);
});

test("매달로 고치면 이미 만든 다음 달에도 들어가고, 그 달만 바꾼 값은 지킨다", () => {
  const plan = { ...PLAN.find((p) => p.id === "관리비"), amount: 300_000 };
  assert.deepEqual(laterRows(make(), "2027-01", [plan], TODAY).map((i) => [i.id, i.amount]), [["2027-02:관리비", 300_000]]);
  assert.deepEqual(laterRows(make({ "2027-02:관리비": { amount: 310_000 } }), "2027-01", [plan], TODAY), []);
});

test("매달로 고쳐도 지난 달은 그대로 두고, 새 항목과 빼기도 다음 달에 닿는다", () => {
  const plan = PLAN.find((p) => p.id === "관리비");
  const d = make();
  // 오늘이 2월이면 1월을 고쳐도 2월부터, 3월이면 이미 지난 2월은 그대로
  assert.deepEqual(laterMonths(d, "2027-01", "2027-02-10").map((m) => m.id), ["2027-02"]);
  assert.deepEqual(laterRows(d, "2027-01", [{ ...plan, amount: 300_000 }], "2027-03-10"), []);
  assert.deepEqual(laterRows(d, "2027-01", [{ ...plan, id: "새것" }], TODAY).map((i) => i.id), ["2027-02:새것"]);
  assert.deepEqual(laterDrops(d, "2027-01", [plan], TODAY).map((i) => i.id), ["2027-02:관리비"]);
  assert.deepEqual(laterDrops(make({ "2027-02:관리비": { amount: 1 } }), "2027-01", [plan], TODAY), []);
});
