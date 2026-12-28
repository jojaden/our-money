// 체크·가계부 개편 검사에 쓰는 가상 자료 — 시안에 없던 경우까지 하나씩.
import "./testImports.mjs";

const { buildDemoData } = await import("./demo-data.ts");

export const NOW = "2025-12-17";

const demo = (today = NOW) => buildDemoData(today);
const settings = (d, patch) => ({ ...d, settings: { ...d.settings, ...patch } });
const edit = (d, id, patch) => ({ ...d, month_items: d.month_items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
const spending = (patch) => ({
  id: "sp-case", date: "2025-12-02", amount: 300_000, category_id: "cat-home", pay_kind: "card", account_id: "card-joint", owner: "joint", paid_by: "a", memo: "가전", created_at: "2025-12-02T10:00:00.000Z", ...patch,
});

/** 값: { data, month?, today? } — 없으면 2025-12, NOW */
export const CASES = {
  "보통": () => ({ data: demo() }),
  "월급날 아침": () => ({ data: demo("2025-11-25"), today: "2025-11-25" }),
  "예진 월급날 전": () => ({ data: demo("2025-12-01"), today: "2025-12-01" }),
  "다음 달 미리 보기": () => {
    const d = demo();
    const next = { ...d.months.at(-1), id: "2026-01" };
    const items = d.month_items.filter((i) => i.month === "2025-12").map((i) => ({ ...i, id: i.id.replace("2025-12", "2026-01"), month: "2026-01", paid: false, paid_at: null, paid_by: null }));
    return { data: { ...d, months: [...d.months, next], month_items: [...d.month_items, ...items] }, month: "2026-01" };
  },
  "지난달": () => ({ data: demo(), month: "2025-11" }),
  "대신 내기와 돌려받기": () => ({ data: edit(demo(), "2025-12:pi-ins-b", { funded_by: "a", repay_in: 0 }) }),
  "저축에서 꺼내기": () => {
    const inflow = { id: "in-1", month: "2025-12", person: "a", kind: "withdraw", amount: 100_000, name: "비상금", account_id: "acc-emergency", plan_item_id: "pi-emergency", created_at: "2025-12-15T01:00:00.000Z" };
    return { data: { ...demo(), month_inflows: [inflow] } };
  },
  "통장 미지정": () => ({ data: edit(demo(), "2025-12:pi-mgmt", { account_id: null }) }),
  "월급통장 미지정": () => ({ data: settings(demo(), { salary_account_b: null }) }),
  "보낸 뒤 금액이 늘었다": () => ({ data: edit(demo(), "2025-12:pi-living", { amount: 1_520_000 }) }),
  "보낸 뒤 금액이 줄었다": () => ({ data: edit(demo(), "2025-12:pi-living", { amount: 1_200_000 }) }),
  "보낸 이체가 없어졌다": () => {
    const d = demo();
    return { data: { ...d, month_items: d.month_items.filter((i) => i.id !== "2025-12:pi-saving") } };
  },
  "정산한 뒤 금액이 늘었다": () => {
    const d = demo();
    const check = { id: "s:2025-12", month: "2025-12", kind: "settle", amount: 500, done_at: "2025-12-16T10:00:00.000Z", done_by: "a" };
    return { data: { ...d, checks: [...d.checks, check] } };
  },
  "할부": () => {
    const d = demo();
    return { data: { ...d, spendings: [...d.spendings, spending({ installment_months: 3 })] } };
  },
  "용돈 기간이 다르다": () => ({ data: settings(demo(), { cycle_start_b: 10 }) }),
  "미분류와 지운 분류": () => {
    const d = demo();
    return { data: { ...d, spendings: [...d.spendings, spending({ id: "sp-none", category_id: null, amount: 12_000 }), spending({ id: "sp-gone", category_id: "cat-deleted", amount: 8_000 })] } };
  },
  "기록 0건": () => ({ data: { ...demo(), spendings: [] } }),
};
