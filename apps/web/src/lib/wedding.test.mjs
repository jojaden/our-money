import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { CASES } from "./check-cases.mjs";

const w = await import("./wedding.ts");
const { cardBills, householdSpendings } = await import("./calc.ts");
const { widgetCalendar } = await import("./calendar.ts");

const item = (patch) => ({ id: "i1", name: "예식장", group_name: "예식", confirmed: true, amount_min: 6_000_000, amount_max: 6_000_000, people: null, unit_price: null, timing: "before", source: "ours", reserve: false, note: "", sort: 0, rev: 1, ...patch });
const pay = (patch) => ({ id: "r:i1", item_id: "i1", name: "", amount: null, due_on: null, pay_kind: null, account_id: null, installment_months: 1, paid_on: null, paid_amount: null, paid_by: null, spending_id: null, sort: 9, rev: 1, ...patch });
const paid = (patch) => pay({ pay_kind: "transfer", paid_on: "2025-11-10", paid_amount: 1_000_000, paid_by: "a", ...patch });
const spend = (patch) => ({ id: "sp1", date: "2025-12-16", amount: 2_000_000, category_id: null, pay_kind: "card", account_id: "card-joint", owner: "joint", paid_by: "b", memo: "예식장", created_at: "2025-12-16T01:00:00.000Z", review: [], ...patch });
const base = CASES["보통"]().data;
const make = (items, payments, patch = {}, settings = {}) => ({ ...base, spendings: [], wedding_items: items, wedding_payments: payments, wedding_todos: [], ...patch, settings: { ...base.settings, wedding_on: true, wedding_date: "2026-05-16", wedding_saved: null, ...settings } });
/** 저장 묶음을 자료에 얹는다 — 서버처럼 차례대로 */
const run = (d, ops) => {
  let out = d;
  for (const o of ops) {
    const list = out[o.table];
    if (o.op === "delete") {
      for (const x of list.filter((r) => o.ids.includes(r.id))) assert.equal(x.paid_on ?? null, null, "낸 줄은 지울 수 없다");
      out = { ...out, [o.table]: list.filter((x) => !o.ids.includes(x.id)) };
      continue;
    }
    let next = [...list];
    for (const row of o.rows) {
      const i = next.findIndex((x) => x.id === row.id);
      if (i < 0) next.push({ ...row, rev: 1 });
      // 같은 내용이면 rev 를 견주기 전에 건너뛴다
      else if (!o.ignore_duplicates && !isDeepStrictEqual({ ...next[i], ...row, rev: 0 }, { ...next[i], rev: 0 })) {
        assert.equal(row.rev, next[i].rev, "읽은 rev 를 돌려보낸다");
        next[i] = { ...next[i], ...row, rev: next[i].rev + 1 };
      }
    }
    out = { ...out, [o.table]: next };
  }
  for (const p of out.wedding_payments) {
    assert.equal(p.amount === null, p.id === `r:${p.item_id}`);
    assert.equal(p.paid_on === null, p.paid_amount === null);
    assert.equal(p.paid_on === null, p.paid_by === null);
    if (p.paid_on === null) assert.equal(p.spending_id, null);
    if (p.pay_kind !== "card") assert.equal(p.installment_months, 1);
  }
  const used = out.wedding_payments.flatMap((p) => p.spending_id ?? []);
  assert.equal(new Set(used).size, used.length);
  return out;
};
const only = (d) => w.weddingItems(d)[0];

test("남은 돈: 나머지 줄은 낸 돈과 정한 줄을 뺀 전부다", () => {
  const d = make([item()], [paid({ id: "p1", amount: 1_000_000, name: "계약금" }), pay({ id: "p2", amount: 2_000_000, name: "중도금" }), pay()]);
  const v = only(d);
  assert.deepEqual([v.paid, v.left, v.total], [1_000_000, { min: 5_000_000, max: 5_000_000 }, { min: 6_000_000, max: 6_000_000 }]);
  assert.deepEqual(v.lines.map((l) => [l.label, l.amount.max]), [["계약금", 1_000_000], ["중도금", 2_000_000], ["잔금", 3_000_000]]);
});

test("줄이 없는 항목은 전액이 남았고, 나머지를 냈으면 끝난 항목이다", () => {
  const none = only(make([item()], []));
  assert.deepEqual([none.left.max, none.lines.length, none.lines[0].virtual, none.lines[0].payment.id], [6_000_000, 1, true, "r:i1"]);
  const over = only(make([item()], [paid({ paid_amount: 6_500_000 })]));
  assert.deepEqual([over.paid, over.left.max, over.total.max], [6_500_000, 0, 6_500_000]);
  const under = only(make([item()], [paid({ paid_amount: 5_500_000 })]));
  assert.deepEqual([under.left.max, under.total.max], [0, 5_500_000]);
  // 나머지 줄이 저장돼 있지 않아도 낸 돈을 뺀 금액이 남아 있다
  const deposit = only(make([item()], [paid({ id: "p1", amount: 1_000_000, name: "계약금" })]));
  assert.deepEqual([deposit.left.max, deposit.lines.map((l) => [l.label, l.virtual])], [5_000_000, [["계약금", false], ["잔금", true]]]);
});

test("범위는 작은 값끼리, 큰 값끼리 더한다", () => {
  const items = [item({ confirmed: false, amount_min: 1_000_001, amount_max: 3_000_003 }), item({ id: "i2", name: "반지", source: "gift", sort: 1 }), item({ id: "i3", name: "여행", timing: "after", confirmed: false, amount_min: 500_000, amount_max: 700_000, sort: 2 })];
  const d = make(items, [paid({ id: "p1", paid_amount: 2_000_000, amount: 2_000_000 }), pay(), pay({ id: "r:i2", item_id: "i2" }), pay({ id: "r:i3", item_id: "i3" })], {}, { wedding_saved: 300_000 });
  const t = w.weddingTotals(d);
  assert.equal(t.paid, 2_000_000);
  assert.deepEqual(t.left, { min: 6_500_000, max: 7_700_003 });
  assert.deepEqual(t.gift, { min: 6_000_000, max: 6_000_000 });
  assert.deepEqual(t.ours, { min: 500_000, max: 1_700_003 });
  // 식 전 · 우리 돈만. 이미 낸 돈이 예상 최솟값을 넘으면 0 에서 멈춘다
  assert.deepEqual(t.prepare, { min: 0, max: 1_000_003 });
  assert.deepEqual([t.confirmed, t.estimated], [0, { min: 0, max: 1_000_003 }]);
  assert.deepEqual(t.toSave, { min: 0, max: 700_003 });
});

test("묶음: 같은 이름끼리 모으고 처음 적은 차례를 지킨다", () => {
  const d = make([item({ sort: 2 }), item({ id: "i2", group_name: "예물", name: "반지", sort: 0 }), item({ id: "i3", name: "사진", sort: 1 })], []);
  assert.deepEqual(w.weddingGroups(d).map((g) => [g.name, g.items.map((v) => v.item.name)]), [["예물", ["반지"]], ["예식", ["사진", "예식장"]]]);
});

test("예비비는 금액에는 들고 낼 것에는 없다", () => {
  const d = make([item({ reserve: true })], [pay({ due_on: "2025-12-20" })]);
  assert.equal(w.weddingTotals(d).prepare.max, 6_000_000);
  const c = w.weddingChecks(d, "2025-12-17");
  assert.deepEqual([c.next, c.rest, c.undated, w.weddingDues(d)], [null, [], [], []]);
});

test("체크: 이번 달에 낼 것이 있으면 이번 달, 없으면 다음으로 낼 달", () => {
  const items = [item(), item({ id: "i2", name: "반지", amount_min: 900_000, amount_max: 900_000, sort: 1 }), item({ id: "i3", name: "예복", sort: 2 })];
  const d = make(items, [pay({ due_on: "2026-02-10" }), pay({ id: "r:i2", item_id: "i2", due_on: "2026-02-03" }), pay({ id: "r:i3", item_id: "i3" })]);
  const c = w.weddingChecks(d, "2025-12-17");
  assert.deepEqual([c.month, c.current, c.count, c.done, c.left.max], ["2026-02", false, 3, 0, 6_900_000]);
  assert.deepEqual([c.next.item.name, c.far, c.rest.map((l) => l.item.name), c.undated.map((l) => l.item.name)], ["반지", true, ["예식장"], ["예복"]]);
  // 지난 날짜는 이번 달에 함께 센다
  const late = w.weddingChecks(make(items, [pay({ due_on: "2025-11-30" }), paid({ id: "r:i2", item_id: "i2", due_on: "2025-12-05", paid_on: "2025-12-05", paid_amount: 900_000 })]), "2025-12-17");
  assert.deepEqual([late.month, late.current, late.count, late.done, late.left.max, late.next.item.name, late.far], ["2025-12", true, 3, 1, 6_000_000, "예식장", false]);
});

test("식 당일에 낼 돈은 날을 안 적어도 결혼식 날이 낼 날이다", () => {
  const d = make([item({ timing: "day" })], [pay()]);
  assert.equal(w.weddingDues(d)[0].due, "2026-05-16");
  assert.equal(w.weddingDues(make([item({ timing: "day" })], [pay()], {}, { wedding_date: null })).length, 0);
});

test("숨겼거나 031 전이면 달력·알림에 넘기는 것이 없다", () => {
  const dated = [pay({ due_on: "2025-12-20" })];
  assert.equal(w.weddingDues(make([item()], dated)).length, 1);
  assert.equal(w.weddingDues(make([item()], dated, {}, { wedding_on: false })).length, 0);
});

const money = { paid_on: "2025-12-17", paid_amount: 6_000_000, paid_by: "joint", pay_kind: "transfer", account_id: null, installment_months: 1, spending_id: null };

test("냈어요와 되돌리기: 줄 하나, 없는 줄은 기본 줄을 먼저 만든다", () => {
  for (const rows of [[pay({ due_on: "2025-12-20" })], []]) {
    const d = make([item()], rows);
    const line = only(d).lines[0];
    const { ops, undo } = w.payOps(line, money);
    const after = run(d, ops);
    assert.deepEqual([only(after).paid, only(after).left.max], [6_000_000, 0]);
    const back = run(after, undo(after));
    assert.deepEqual([only(back).paid, only(back).left.max, only(back).lines.length], [0, 6_000_000, 1]);
    assert.equal(back.wedding_payments[0].due_on, rows[0]?.due_on ?? null);
  }
  // 두 폰이 동시에: 둘째 폰은 이미 바뀐 줄이라 rev 가 맞지 않아 거절된다
  const d = make([item()], []);
  const by = (paid_by) => w.payOps(only(d).lines[0], { ...money, paid_by }).ops;
  assert.throws(() => run(run(d, by("a")), by("b")), /rev/);
});

test("덜 냈고 나머지는 다음에: 낸 만큼 줄이 생기고 나머지 줄은 남는다", () => {
  for (const rows of [[pay({ due_on: "2025-12-20", name: "잔금" })], []]) {
    const d = make([item()], rows);
    const { ops, undo } = w.payOps(only(d).lines[0], { ...money, paid_amount: 1_234_567 }, { keepRest: true, id: "new", name: "중도금" });
    const after = run(d, ops);
    assert.deepEqual([only(after).paid, only(after).left.max, only(after).total.max], [1_234_567, 4_765_433, 6_000_000]);
    const back = run(after, undo(after));
    assert.deepEqual([only(back).left.max, back.wedding_payments.map((p) => p.id)], [6_000_000, ["r:i1"]]);
  }
});

test("가계부 기록 옮기기와 되돌리기: 카드값은 그대로, 기록은 가계부에서 빠졌다 돌아온다", () => {
  const s = spend({ installment_months: 3 });
  const d = make([item({ amount_min: 2_000_000, amount_max: 2_000_000 })], [], { spendings: [s] });
  const bills = (x) => ["2025-12", "2026-01", "2026-02", "2026-03", "2026-04"].map((m) => cardBills(x, m).map((b) => [b.card.id, b.dueAmount]));
  const { ops, undo } = w.payOps(only(d).lines[0], w.fromSpending(s));
  const after = run(d, ops);
  assert.deepEqual(bills(after), bills(d));
  assert.deepEqual(householdSpendings(after), []);
  const p = after.wedding_payments[0];
  assert.deepEqual([p.spending_id, p.paid_on, p.paid_amount, p.account_id, p.installment_months, p.paid_by], ["sp1", s.date, s.amount, s.account_id, 3, "b"]);
  const back = run(after, undo(after));
  assert.deepEqual(bills(back), bills(d));
  assert.deepEqual(householdSpendings(back), [s]);
});

test("같은 금액 기록은 모두 내놓고 고르지 않는다", () => {
  const d = make([item()], [], { spendings: [spend(), spend({ id: "sp2", date: "2025-12-10" }), spend({ id: "cash", pay_kind: "cash" }), spend({ id: "off", review: ["canceled"] }), spend({ id: "won", amount: 2_000_001 }), spend({ id: "old", date: "2025-09-01" })] });
  assert.deepEqual(w.recordsFor(d, 2_000_000, "2025-12-17").map((x) => x.id), ["sp1", "sp2"]);
  const linked = { ...d, wedding_payments: [paid({ pay_kind: "card", spending_id: "sp1" })] };
  assert.deepEqual(w.recordsFor(linked, 2_000_000, "2025-12-17").map((x) => x.id), ["sp2"]);
});

test("지출 하나에 맞는 결혼 결제: 금액이 하나로 정해진 안 낸 줄과, 카드로 냈는데 잇지 않은 줄", () => {
  const two = { amount_min: 2_000_000, amount_max: 2_000_000 };
  const items = [item(two), item({ id: "i2", name: "예복", ...two, confirmed: false, sort: 1 }), item({ id: "i3", name: "여행", confirmed: false, amount_min: 1_000_000, amount_max: 3_000_000, sort: 2 }), item({ id: "i4", name: "반지", ...two, sort: 3 }), item({ id: "i5", name: "예비비", ...two, reserve: true, sort: 4 })];
  const card = { id: "r:i4", item_id: "i4", pay_kind: "card", account_id: "card-joint", paid_amount: 2_000_000, paid_on: "2025-12-15" };
  const d = make(items, [paid(card)], { spendings: [spend()] });
  assert.deepEqual(w.linesFor(d, spend()).map((l) => l.item.name), ["반지", "예식장", "예복"]);
  assert.deepEqual(w.linesFor(d, spend({ account_id: "other" })).map((l) => l.item.name), ["예식장", "예복"]);
  assert.deepEqual(w.linesFor(d, spend({ pay_kind: "cash", account_id: null })), []);
  // 숨겨도 이미 낸 것과 같은 기록은 옮길 수 있어야 카드값에 두 번 남지 않는다. 안 낸 항목은 권하지 않는다
  assert.deepEqual(w.linesFor({ ...d, settings: { ...d.settings, wedding_on: false } }, spend()).map((l) => l.item.name), ["반지"]);
  assert.equal(w.paidTwin(d, spend()).item.name, "반지");
  assert.equal(w.paidTwin(d, spend({ date: "2025-12-30" })), null);
});

test("늦게 온 카드 기록을 낸 결제에 잇고 푼다", () => {
  const s = spend({ date: "2025-12-15", paid_by: "a" });
  const d = make([item()], [paid({ id: "p1", amount: 2_000_000, pay_kind: "card", account_id: "card-joint", paid_amount: 2_000_000, paid_on: "2025-12-16", paid_by: "joint" }), pay()], { spendings: [s] });
  const line = only(d).lines[0];
  const { ops, undo } = w.linkOps(line.payment, s);
  const after = run(d, ops);
  const p = after.wedding_payments.find((x) => x.id === "p1");
  // 누가 냈는지는 사람이 고른 값을 둔다
  assert.deepEqual([p.spending_id, p.paid_on, p.paid_by], ["sp1", "2025-12-15", "joint"]);
  const back = run(after, undo(after)).wedding_payments.find((x) => x.id === "p1");
  assert.deepEqual([back.spending_id, back.paid_on], [null, "2025-12-16"]);
});

test("확인 필요: 이은 기록이 취소됐거나 값이 달라졌을 때만", () => {
  const p = paid({ pay_kind: "card", account_id: "card-joint", paid_amount: 2_000_000, paid_on: "2025-12-16", spending_id: "sp1" });
  const issue = (patch) => w.issueOf(p, spend(patch));
  assert.equal(issue({}), null);
  assert.equal(issue({ review: ["category"], memo: "다른 이름", paid_by: "a" }), null);
  assert.equal(issue({ review: ["canceled"] }), "canceled");
  for (const patch of [{ amount: 1 }, { date: "2025-12-15" }, { account_id: "x" }, { installment_months: 2 }]) assert.equal(issue(patch), "changed");
  // 불러온 기간 밖이라 기록을 모르면 말하지 않는다
  assert.equal(w.issueOf(p, undefined), null);
  assert.equal(w.issueOf({ ...p, spending_id: null }, undefined), null);
});

test("항목 저장: 새 항목은 나머지 줄과 함께, 남은 돈이 생기면 나머지 줄을 채운다", () => {
  const d = make([], []);
  const it = item({ id: "n1" });
  const after = run(d, w.saveItemOps([], it, [pay({ id: "a1", item_id: "n1", amount: 500_000, rev: undefined })]));
  assert.deepEqual(after.wedding_payments.map((p) => p.id).sort(), ["a1", "r:n1"]);
  assert.equal(only(after).left.max, 6_000_000);
  // 가져온 자료: 계약금만 적힌 항목의 금액을 올리면 나머지가 생긴다
  const covered = make([item({ amount_min: 1_000_000, amount_max: 1_000_000 })], [paid({ id: "p1", amount: 1_000_000 })]);
  const raised = run(covered, w.saveItemOps(covered.wedding_payments, { ...covered.wedding_items[0], amount_min: 3_000_000, amount_max: 3_000_000 }, covered.wedding_payments));
  assert.equal(only(raised).left.max, 2_000_000);
  // 손대지 않은 줄은 보내지 않는다 — 그사이 상대가 낸 줄과 부딪치지 않게
  assert.deepEqual(w.saveItemOps(after.wedding_payments, after.wedding_items[0], structuredClone(after.wedding_payments)).map((o) => o.table), ["wedding_items"]);
  // 뺀 줄은 지운다
  const less = run(after, w.saveItemOps(after.wedding_payments, after.wedding_items[0], after.wedding_payments.filter((p) => p.id !== "a1")));
  assert.deepEqual(less.wedding_payments.map((p) => p.id), ["r:n1"]);
  // 창을 연 사이 상대가 넣은 줄은 지우지 않는다
  const open = after.wedding_payments;
  const joined = { ...after, wedding_payments: [...open, pay({ id: "late", item_id: "n1", amount: 700_000 })] };
  assert.ok(run(joined, w.saveItemOps(open, after.wedding_items[0], open)).wedding_payments.some((p) => p.id === "late"));
  // 낸 줄을 빼면 안 낸 것으로 돌린 뒤에 지운다 (서버는 낸 줄 삭제를 거절한다)
  const was = [paid({ id: "p1", amount: 1_000_000 })];
  const ops = w.saveItemOps(was, item(), []).filter((o) => o.table === "wedding_payments");
  assert.deepEqual(ops.map((o) => o.op), ["upsert", "upsert", "delete"]);
  assert.equal(ops[1].rows.find((r) => r.id === "p1").paid_on, null);
});

test("총액을 다 나눠 적었어도 적게 낸 차액은 남은 돈이다", () => {
  const parts = [pay({ id: "a1", name: "계약금", amount: 2_000_000, rev: undefined }), pay({ id: "a2", name: "중도금", amount: 4_000_000, rev: undefined })];
  const d = run(make([], []), w.saveItemOps([], item(), parts));
  assert.deepEqual([only(d).left.max, only(d).lines.length], [6_000_000, 2]);
  const after = run(d, w.payOps(only(d).lines[0], { ...money, paid_amount: 1_500_000 }).ops);
  assert.deepEqual([only(after).left.max, only(after).total.max], [4_500_000, 6_000_000]);
});

test("항목 저장: 다른 줄로 옮겨 단 기록은 푼 줄을 먼저 보낸다 — 한 기록에 두 줄이 이어지는 순간이 없게", () => {
  const was = [paid({ id: "p1", amount: 2_000_000, pay_kind: "card", account_id: "card-joint", spending_id: "sp1" }), pay()];
  const now = [pay({ id: "p0", amount: 2_000_000, ...w.fromSpending(spend()), rev: undefined }), { ...was[0], paid_on: null, paid_amount: null, paid_by: null, spending_id: null }, was[1]];
  const ops = w.saveItemOps(was, item(), now).filter((o) => o.table === "wedding_payments");
  assert.deepEqual(ops.map((o) => o.rows.map((x) => x.id)), [["p1"], ["p0"]]);
});

test("항목 저장: 창을 연 뒤 상대가 나머지를 냈으면 이름만 고친 저장이 그것을 덮지 않는다", () => {
  const s = spend({ amount: 6_000_000 });
  const opened = make([item()], [], { spendings: [s] });
  const server = run(opened, w.payOps(only(opened).lines[0], { ...w.fromSpending(s), paid_by: "b" }).ops);
  const saved = run(server, w.saveItemOps([], item({ name: "예식장 본식" }), []));
  assert.equal(saved.wedding_items[0].name, "예식장 본식");
  assert.deepEqual(saved.wedding_payments, server.wedding_payments);
  // 날짜를 넣었다 지운 것은 고친 것이 아니다
  const cleared = { ...w.blankPayment("i1"), sort: 99 };
  assert.deepEqual(run(server, w.saveItemOps([], item({ name: "예식장 본식" }), [cleared])).wedding_payments, server.wedding_payments);
});

test("항목 저장: 저장된 적 없는 나머지 줄을 고쳤으면 처음 rev 로 견주게 보낸다", () => {
  const opened = make([item()], []);
  const dated = { ...w.blankPayment("i1"), sort: 99, due_on: "2026-01-10" };
  const ops = w.saveItemOps([], item(), [dated]);
  assert.deepEqual([run(opened, ops).wedding_payments[0].due_on, run(opened, ops).wedding_payments.length], ["2026-01-10", 1]);
  // 상대가 먼저 냈으면(rev 2) 저장 전체가 충돌로 거절된다
  const server = run(opened, w.payOps(only(opened).lines[0], { paid_on: "2025-12-20", paid_amount: 6_000_000, paid_by: "b", pay_kind: "transfer", account_id: null, installment_months: 1, spending_id: null }).ops);
  assert.throws(() => run(server, ops), /읽은 rev/);
});

test("항목 저장: 답을 잃어 다시 보낸 저장 뒤에도 다음 수정이 거절되지 않는다", () => {
  const fresh = item();
  delete fresh.rev;
  const dated = { ...w.blankPayment("i1"), sort: 99, due_on: "2026-01-10" };
  for (const rest of [dated, { ...dated, pay_kind: "transfer", paid_on: "2025-12-16", paid_amount: 6_000_000, paid_by: "a" }]) {
    const ops = w.saveItemOps([], fresh, [rest]);
    const server = run(run(make([], []), ops), ops);
    // 다시 보낸 것은 모두 건너뛰어 답에 rev 가 없다 — 이 폰에는 보낸 값만 남는다
    const here = ops.filter((o) => o.table === "wedding_payments" && !o.ignore_duplicates).reduce((x, o) => ({ ...x, ...o.rows.find((r) => r.id === "r:i1") }), {});
    const next = run(server, w.saveItemOps([here], fresh, [{ ...here, due_on: "2026-02-10" }]));
    assert.equal(next.wedding_payments[0].due_on, "2026-02-10");
  }
});

test("항목 저장: 낡은 창에서 넣은 날짜는 상대가 먼저 넣은 날짜를 말없이 덮지 않고, 빈 나머지 줄에는 들어간다", () => {
  const opened = make([item()], []);
  const dated = (due_on) => w.saveItemOps([], item(), [{ ...w.blankPayment("i1"), sort: 99, due_on }]);
  assert.throws(() => run(run(opened, dated("2026-01-10")), dated("2026-02-10")), /읽은 rev/);
  assert.equal(run(run(opened, w.saveItemOps([], item(), [])), dated("2026-02-10")).wedding_payments[0].due_on, "2026-02-10");
});

test("항목 저장: 이 폰에서 막 넣어 rev 를 아직 모르는 줄도 견주고 보낸다", () => {
  const part = { ...w.blankPayment("i1", "p1"), name: "계약금", amount: 1_000_000 };
  const rest = w.blankPayment("i1");
  const fresh = item();
  delete fresh.rev;
  const server = run(make([], []), w.saveItemOps([], fresh, [part, rest]));
  const ops = w.saveItemOps([part, rest], { ...fresh, name: "예식장 본식" }, [{ ...part, name: "예약금" }, rest]);
  assert.equal(run(server, ops).wedding_payments.find((p) => p.id === "p1").name, "예약금");
  const partner = run(server, [{ table: "wedding_payments", op: "upsert", rows: [{ ...server.wedding_payments.find((p) => p.id === "p1"), pay_kind: "transfer", paid_on: "2025-12-20", paid_amount: 1_000_000, paid_by: "b" }] }]);
  assert.throws(() => run(partner, ops), /읽은 rev/);
});

test("지운 항목 되돌리기: rev 를 지닌 줄도 그대로 다시 들어간다", () => {
  const before = [pay({ rev: 4, due_on: "2026-01-10" })];
  const d = run(make([], []), w.saveItemOps([], item({ rev: 3 }), before));
  assert.deepEqual([d.wedding_items.length, d.wedding_payments.length, d.wedding_payments[0].due_on], [1, 1, "2026-01-10"]);
});

test("이 창에서 이음을 푼 기록은 다시 고를 수 있다", () => {
  const linked = paid({ pay_kind: "card", account_id: "card-joint", paid_amount: 2_000_000, spending_id: "sp1" });
  const d = make([item()], [linked], { spendings: [spend()] });
  const moved = new Map([["sp1", spend()]]);
  const ids = (rows) => w.recordsFor(d, 2_000_000, "2025-12-17", { itemId: "i1", rows, moved }).map((x) => x.id);
  assert.deepEqual(ids([linked]), []);
  assert.deepEqual(ids([{ ...linked, paid_on: null, paid_amount: null, paid_by: null, spending_id: null }]), ["sp1"]);
});

test("DB 가 받는 날짜만 받는다 — 해를 덜 친 0026년은 거절", () => {
  assert.deepEqual(["0026-12-30", "1999-12-31", "2000-01-01", "2100-12-31", "2101-01-01", ""].map(w.dayOk), [false, false, true, true, false, false]);
});

test("항목 지우기: 결제 줄 먼저, 낸 돈이 있으면 못 지운다", () => {
  const d = make([item()], [pay(), pay({ id: "p1", amount: 5 })]);
  const after = run(d, w.removeItemOps(d, "i1"));
  assert.deepEqual([after.wedding_items, after.wedding_payments], [[], []]);
  assert.equal(w.removeItemOps(make([item()], [paid()]), "i1"), null);
});

test("창을 연 뒤 같은 항목에 같은 금액이 낸 것으로 적혔으면 찾는다", () => {
  const part = paid({ id: "p1", amount: 1_000_000, paid_by: "b" });
  const d = make([item(), item({ id: "i2" })], [part, pay(), paid({ id: "r:i2", item_id: "i2" })]);
  assert.equal(w.samePaid(d, "i1", 1_000_000, new Set()).id, "p1");
  assert.equal(w.samePaid(d, "i1", 1_000_000, new Set(["p1"])), null);
  assert.equal(w.samePaid(d, "i1", 900_000, new Set()), null);
});

test("정산을 끝낸 달: 옮기면 정산할 돈이 바뀌는 달만 알린다", () => {
  const s = spend({ account_id: null, paid_by: "b", amount: 2_000_000 });
  const settled = (month) => ({ id: `s:${month}`, month, kind: "settle", amount: 1, done_at: "2025-12-17T00:00:00Z", done_by: "a" });
  const d = make([item()], [pay()], { spendings: [s], checks: [] });
  assert.deepEqual(w.settledShifts(d, s), []);
  const months = ["2025-11", "2025-12"].map(settled);
  const [shift, ...more] = w.settledShifts({ ...d, checks: months }, s);
  assert.deepEqual([shift.month, more.length], ["2025-12", 0]);
  assert.equal(shift.before.from, "a");
  assert.ok(shift.before.amount > 0);
  assert.equal(shift.after?.amount ?? 0, 0);
  // 공동 카드로 냈거나 혼자 쓴 돈은 정산에 들지 않는다
  for (const x of [{ ...s, account_id: "card-joint" }, { ...s, owner: "b" }]) assert.deepEqual(w.settledShifts({ ...d, spendings: [x], checks: months }, x), []);
  // 할부는 나눠 든 달마다
  const split = { ...s, installment_months: 3 };
  assert.deepEqual(w.settledShifts({ ...d, spendings: [split], checks: ["2025-12", "2026-01"].map(settled) }, split).map((x) => x.month), ["2025-12", "2026-01"]);
});

test("위젯 목록: 같은 날 이름이 같은 결혼 줄도 하나씩 남는다", () => {
  const items = [item({ name: "드레스" }), item({ id: "i2", name: "드레스", amount_min: 500_000, amount_max: 500_000 })];
  const d = make(items, [pay({ due_on: "2025-12-20" }), pay({ id: "r:i2", item_id: "i2", due_on: "2025-12-20" })]);
  const { up, chk } = widgetCalendar(d, "2025-12-17");
  const mine = up.filter((u) => u.t === "드레스");
  assert.deepEqual(mine.map((u) => [u.s, u.k, "key" in u]), [["2025-12-20", 1, false], ["2025-12-20", 1, false]]);
  assert.equal(new Set(mine.map((u) => u.n)).size, 2);
  assert.equal(chk["2025-12-20"][1], up.filter((u) => u.k && u.s === "2025-12-20").length);
});

test("031 전 자료(표 없음)에서도 멈추지 않는다", () => {
  const { wedding_items, wedding_payments, wedding_todos, ...bare } = base;
  void wedding_items; void wedding_payments; void wedding_todos;
  const { wedding_on, wedding_date, wedding_saved, ...settings } = base.settings;
  void wedding_on; void wedding_date; void wedding_saved;
  const old = { ...bare, settings };
  assert.equal(w.weddingReady(old.settings), false);
  assert.deepEqual(w.weddingDues(old), []);
  assert.deepEqual(w.linesFor(old, spend()), []);
});
