import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
const { buildDemoData } = await import("./demo-data.ts");
const { HOME_CARDS, balanceNote, billNote, dayRecords, dueRows, homeRecords, reviewAsk, reviewValues } = await import("./home.ts");
const { spentByDay } = await import("./calendar.ts");
const { normalize } = await import("./arrange.ts");
const { currentMonth, periodProgress, addMonths, livingStatus } = await import("./calc.ts");

test("12월 17일에는 가계부 시작일에 따라 선택 월과 이전 월이 달라진다", () => {
  const today = "2026-12-17";
  const month = currentMonth(25, today);
  assert.equal(month, "2026-12");
  assert.equal(addMonths(month, -1), "2026-11");
  assert.equal(addMonths(month, 1), "2027-01");
  assert.equal(periodProgress(month, 25, today).daysLeft, 8);
  assert.equal(currentMonth(10, today), "2027-01");
  assert.equal(addMonths(currentMonth(10, today), -1), "2026-12");
});

test("오늘 산 할부는 결제자와 원금을 그대로 두고 지난달 구매의 오늘 회차는 이전 기록에 남긴다", () => {
  const today = "2026-12-17";
  const data = buildDemoData(today);
  const purchase = { ...data.spendings[0], date: today, owner: "joint", paid_by: "b", pay_kind: "card", amount: 30000, installment_months: 3 };
  data.spendings = [purchase, { ...purchase, id: "past", date: "2026-11-17" }];
  const { recent } = homeRecords(data, "2026-12", today, today);
  assert.deepEqual(dayRecords(data, today), [purchase]);
  assert.deepEqual(recent.map((r) => [r.id, r.date, r.amount, r.inst.no]), [["past", today, 10000, 2]]);
  assert.equal(recent[0].inst.orig, data.spendings[1]);
});

test("가계부 월이 바뀌는 날에만 오늘 기록의 위치가 바뀌고 월 최근 기록은 네 건까지 보인다", () => {
  const today = "2026-12-25";
  const data = buildDemoData(today);
  const jan = homeRecords(data, "2027-01", today, today);
  assert.ok(jan.current);
  const dec = homeRecords(data, "2026-12", today, "2026-12-24");
  assert.equal(dec.current, false);
  assert.equal(dec.recent.length, 4);
  assert.ok(dec.recent.every((r) => r.date < today));
});

test("생활비 한 줄은 상태마다 답이 다르다", () => {
  const line = (over) => {
    const s = { budget: 1400000, spent: 700000, left: 700000, reserved: 0, available: 700000, pace: 1000000, daysLeft: 8, perDay: 87500, ...over };
    const note = balanceNote(s);
    return note && [Boolean(note.warn), `${note.before}${note.amount ?? ""}${note.after ?? ""}`];
  };
  assert.deepEqual(line({}), [false, "오늘부터 8일간 하루 87,500원씩 쓸 수 있어요"]);
  assert.deepEqual(line({ daysLeft: 1, perDay: 700000 }), [false, "오늘 700,000원 쓸 수 있어요"]);
  assert.deepEqual(line({ pace: 667333 }), [true, "예상보다 32,667원 더 썼어요"]);
  assert.deepEqual(line({ reserved: 700000, available: 0, perDay: null }), [true, "일정에 남겨 둔 돈을 빼면 쓸 수 있는 돈이 없어요"]);
  assert.equal(line({ spent: 1500000, left: -100000, available: -100000, perDay: null }), null);
  assert.deepEqual(line({ budget: 0, spent: 0, left: 0, available: 0, pace: 0, perDay: null }), [false, "8일 남았어요"]);
  assert.deepEqual(line({ left: 5, available: 5, spent: 999995, perDay: 0 }), [false, "8일 남았어요"]);
  assert.equal(line({ pace: null, daysLeft: 0, perDay: null }), null);
});

test("예약이 있으면 한 줄의 하루 금액도 예약을 뺀 돈으로 나눈다", () => {
  const data = buildDemoData("2026-12-12");
  data.events = [{ ...data.events[0], owner: "joint", todo: false, start_date: "2026-12-22", end_date: null, repeat: "none", dday: false, living_reserve: 300000 }];
  assert.equal(balanceNote(livingStatus(data, "2026-12", "2026-12-12")).amount, "38,838원");
});

test("저장해 둔 홈 카드 순서를 지키고, 바꾼 적이 없거나 망가졌으면 새 기본 순서로 연다", () => {
  const order = (saved) => normalize(saved, HOME_CARDS);
  assert.deepEqual(order(undefined), HOME_CARDS);
  assert.deepEqual(order("living"), HOME_CARDS);
  assert.deepEqual(order([null, 3, "없는 카드"]), HOME_CARDS);
  const old = ["living", "todo", "today", "allowance", "cards", "recent"];
  const mine = ["recent", "today", "today", "living", "allowance", "cards", "todo"];
  const kept = (keys) => keys.filter((k, i) => HOME_CARDS.includes(k) && keys.indexOf(k) === i);
  assert.deepEqual(order(old), kept(old));
  assert.deepEqual(order(mine), kept(mine));
  // 저장한 뒤에 생긴 카드는 기본 자리에
  const grown = order(["recent", "living"]);
  assert.equal(grown[0], "recent");
  assert.deepEqual([...grown].sort(), [...HOME_CARDS].sort());
});

test("챙길 것은 지난 일 → 오늘 일 → 확인할 지출 → 다음 일 순으로 세 줄까지, 건수는 전부 센다", () => {
  const pick = (ready, early = 0, reviews = 0) => {
    const { count, rows } = dueRows({ ready, overdue: (t) => t.startsWith("지난"), today: (t) => t.startsWith("오늘"), early, reviews });
    return [count, ...rows.map((r) => (r.kind === "task" ? r.task : r.kind))];
  };
  assert.deepEqual(pick(["지난1", "오늘1", "다음1", "다음2"], 0, 2), [6, "지난1", "오늘1", "review"]);
  assert.deepEqual(pick(["다음1", "다음2"], 0, 1), [3, "review", "다음1"]);
  assert.deepEqual(pick(["지난1"], 0, 1), [2, "지난1", "review"]);
  assert.deepEqual(pick(["지난1", "지난2", "지난3", "지난4"], 0, 1), [5, "지난1", "지난2", "지난3"]);
  assert.deepEqual(pick(["다음1"], 3, 0), [4, "early", "다음1"]);
  assert.deepEqual(pick(["다음1"]), [1, "다음1"]);
  assert.deepEqual(pick([]), [0]);
});

test("확인할 지출은 실제 사유를 말한다", () => {
  assert.equal(reviewAsk(["category"]), "분류를 확인해 주세요");
  assert.equal(reviewAsk(["card", "owner"]), "카드·누구 돈을 확인해 주세요");
  assert.equal(reviewAsk(["category", "duplicate"]), "두 번 기록됐는지 확인해 주세요");
  assert.equal(reviewAsk(["duplicate", "canceled"]), "승인이 취소됐는지 확인해 주세요");
});

test("카드값 한 줄은 가장 가까운 출금일을 말하고 사흘 전부터 강조한다", () => {
  const bill = (dueAmount, dueDate, usingAmount = 0) => ({ dueAmount, dueDate, usingAmount });
  const note = (bills, today = "2026-12-17") => {
    const n = billNote(bills, "2026-12", today);
    return n && [n.title, n.sub, n.amount, n.soon];
  };
  assert.deepEqual(note([bill(100, "2026-12-25"), bill(50, "2026-12-25")]), ["12월 카드값", "12월 25일 출금 예정", 150, false]);
  assert.deepEqual(note([bill(100, "2026-12-23"), bill(50, "2026-12-20"), bill(7, "2026-12-01")]), ["12월 카드값", "12월 20일부터 출금 예정", 157, true]);
  assert.deepEqual(note([bill(100, "2026-12-17")]), ["12월 카드값", "오늘 출금 예정", 100, true]);
  assert.deepEqual(note([bill(100, "2026-12-14")]), ["12월 카드값", "12월 14일 출금", 100, false]);
  assert.deepEqual(note([bill(100, null)]), ["12월 카드값", "결제일 미지정", 100, false]);
  assert.deepEqual(note([bill(0, "2026-12-25", 300)]), ["다음 카드값", "이번 달 결제 없음", 300, false]);
  assert.equal(note([bill(0, "2026-12-25")]), null);
  assert.equal(note([]), null);
});

test("그날 내역의 합은 달력 칸과 같다: 할부는 산 날 전액, 회차만 배분된 날은 없음", () => {
  const data = buildDemoData("2026-12-17");
  const base = { ...data.spendings[0], owner: "joint", pay_kind: "card", installment_months: 1 };
  data.spendings = [
    { ...base, id: "inst", date: "2026-11-16", paid_by: "b", amount: 90000, installment_months: 3 },
    { ...base, id: "a1", date: "2026-12-17", paid_by: "a", amount: 1234 },
    { ...base, id: "b1", date: "2026-12-17", paid_by: "b", amount: 100 },
  ];
  const cells = spentByDay(data, "2026-11-01", "2026-12-31");
  const sum = (d) => dayRecords(data, d).reduce((n, x) => n + x.amount, 0);
  assert.equal(sum("2026-11-16"), 90000);
  assert.deepEqual(dayRecords(data, "2026-11-16").map((x) => x.paid_by), ["b"]);
  assert.equal(sum("2026-12-17"), 1334);
  assert.deepEqual(dayRecords(data, "2026-12-16"), []);
  for (const d of ["2026-11-16", "2026-12-16", "2026-12-17"]) assert.equal(sum(d), cells.get(d) ?? 0);
});

test("주간 띠: 고르지 않은 월은 기간 마지막 날, 제목은 오늘이 든 주에서 센다", async () => {
  const { defaultDay, weekTitle, dayAmountParts } = await import("./homeDay.ts");
  const today = "2026-12-17";
  assert.equal(defaultDay("2026-12", 25, today), today);
  assert.equal(defaultDay("2026-11", 25, today), "2026-11-24");
  assert.equal(defaultDay("2027-01", 25, today), "2027-01-24");
  assert.equal(defaultDay("2026-12", 25, "2026-12-25"), "2026-12-24");
  assert.deepEqual(["2026-12-19", "2026-12-20", "2026-12-12", "2026-12-05", "2027-01-01"].map((d) => weekTitle(d, today)), ["이번 주", "다음 주", "지난주", "11월 29일 주간", "12월 27일 주간"]);
  assert.deepEqual(dayAmountParts(27800), [["27,", "800"]]);
  assert.deepEqual(dayAmountParts(132000), [["13", "만"], ["2", "천"]]);
  assert.deepEqual(dayAmountParts(123456789), [["1", "억"], ["2,", "345", "만"], ["6,", "789"]]);
});

const purchases = (dates, today = "2026-12-17") => {
  const data = buildDemoData(today);
  const base = { ...data.spendings[0], owner: "joint", paid_by: "a", pay_kind: "card", amount: 30000, installment_months: 1 };
  data.spendings = dates.map((date, i) => ({ ...base, id: `p${i}`, date, created_at: `2026-12-01T00:00:${String(i).padStart(2, "0")}.000Z` }));
  return data;
};
const ids = (rows) => rows.map((r) => r.id);

test("고른 날의 거래만 이전 기록에서 빠지고 오늘 거래는 다른 날을 고르면 이전 기록에 남는다", () => {
  const today = "2026-12-17";
  const data = purchases([today, "2026-12-10", "2026-12-09"]);
  assert.deepEqual(ids(homeRecords(data, "2026-12", today, today).recent), ["p1", "p2"]);
  assert.deepEqual(ids(homeRecords(data, "2026-12", today, "2026-12-10").recent), ["p0", "p2"]);
});

test("다른 달은 띠가 보이는 날(그 기간의 마지막 날)의 거래를 이전 기록에서 뺀다", () => {
  const data = purchases(["2026-11-24", "2026-11-20"]);
  const nov = homeRecords(data, "2026-11", "2026-12-17", "2026-11-24");
  assert.deepEqual(ids(nov.recent), ["p1"]);
  assert.equal(nov.above, true);
});

test("이전 기록은 고른 날을 뺀 뒤에도 네 줄을 채우고, 뺀 것이 없으면 above 가 아니다", () => {
  const data = purchases(["2026-12-10", "2026-12-09", "2026-12-08", "2026-12-07", "2026-12-06", "2026-12-05"]);
  assert.deepEqual(ids(homeRecords(data, "2026-12", "2026-12-17", "2026-12-10").recent), ["p1", "p2", "p3", "p4"]);
  assert.equal(homeRecords(data, "2026-12", "2026-12-17", "2026-12-01").above, false);
});

test("고른 날에 배분된 이전 구매의 할부 회차는 이전 기록에 남는다", () => {
  const data = purchases(["2026-11-10"]);
  data.spendings[0].installment_months = 3;
  const { recent, above } = homeRecords(data, "2026-12", "2026-12-17", "2026-12-10");
  assert.deepEqual(recent.map((r) => [r.date, r.inst.no]), [["2026-12-10", 2]]);
  assert.equal(above, false);
});

test("홈에서 바로 확인할 수 있는 것은 사유가 모두 '값이 있는 칸'일 때뿐이다", () => {
  const data = buildDemoData("2026-12-17");
  const card = data.accounts.find((a) => a.kind === "card");
  const category = data.categories[0];
  const base = { ...data.spendings[0], pay_kind: "card", account_id: card.id, category_id: category.id, owner: "joint", memo: "편의점", installment_months: 1 };
  const values = (review, over = {}) => reviewValues(data, { ...base, ...over, review });

  assert.deepEqual(values(["category"]), [`분류 ${category.name}`]);
  assert.deepEqual(values(["card", "owner", "installment", "merchant"]), [`카드 ${card.name}`, "누구 돈 공동 생활비", "할부 일시불", "가게 이름 편의점"]);
  assert.deepEqual(values(["owner"], { owner: "b" }), [`누구 돈 ${data.settings.name_b} 용돈`]);
  assert.deepEqual(values(["installment"], { installment_months: 3 }), ["할부 3개월"]);
});

test("값이 비었거나 취소·중복이 섞이면 홈에서 확인하지 않는다", () => {
  const data = buildDemoData("2026-12-17");
  const card = data.accounts.find((a) => a.kind === "card");
  const base = { ...data.spendings[0], pay_kind: "card", account_id: card.id, category_id: data.categories[0].id, memo: "편의점" };
  const values = (review, over = {}) => reviewValues(data, { ...base, ...over, review });

  assert.equal(values(["category"], { category_id: null }), null);
  assert.equal(values(["category"], { category_id: "gone" }), null);
  assert.equal(values(["card"], { account_id: null }), null);
  assert.equal(values(["card"], { pay_kind: "cash" }), null);
  assert.equal(values(["installment"], { pay_kind: "cash" }), null);
  assert.equal(values(["merchant"], { memo: "  " }), null);
  assert.equal(values(["category", "canceled"]), null);
  assert.equal(values(["duplicate"]), null);
  assert.equal(values(["something-new"]), null);
  assert.equal(values([]), null);
});
