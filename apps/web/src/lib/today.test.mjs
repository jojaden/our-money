import assert from "node:assert/strict";
import { test } from "node:test";
import { dateText, dayPart, msToNextPart, todayByPayer } from "./today.ts";

const at = (h, m = 0) => new Date(2026, 11, 17, h, m);

test("06시부터 18시 전까지 낮, 나머지는 밤", () => {
  assert.equal(dayPart(at(5, 59)), "night");
  assert.equal(dayPart(at(6)), "day");
  assert.equal(dayPart(at(17, 59)), "day");
  assert.equal(dayPart(at(18)), "night");
  assert.equal(dayPart(at(23, 30)), "night");
});

test("다음 경계까지 남은 시간", () => {
  assert.equal(msToNextPart(at(5)), 3_600_000);
  assert.equal(msToNextPart(at(17, 30)), 1_800_000);
  assert.equal(msToNextPart(at(23)), 7 * 3_600_000);
});

const row = (id, date, paid_by, amount, created_at, owner = "joint") => ({ id, date, paid_by, owner, amount, created_at });

test("오늘 거래만, 결제한 사람별로 원 단위 그대로 모은다", () => {
  const got = todayByPayer(
    [
      row("1", "2026-12-17", "a", 32_600, "2026-12-17T09:00:00Z"),
      row("2", "2026-12-17", "b", 4_800, "2026-12-17T10:00:00Z", "b"),
      row("3", "2026-12-16", "a", 9_999, "2026-12-16T10:00:00Z"),
      // 공동 비용이어도 예진이 결제했으면 예진 쪽
      row("4", "2026-12-17", "b", 1_234_567, "2026-12-17T11:00:00Z"),
    ],
    "2026-12-17",
  );
  assert.equal(got.a.total, 32_600);
  assert.equal(got.b.total, 1_239_367);
  assert.deepEqual(got.b.items.map((s) => s.id), ["4", "2"]);
});

test("오늘 기록이 없으면 0원 · 0건", () => {
  const got = todayByPayer([row("1", "2026-12-16", "a", 1000, "2026-12-16T00:00:00Z")], "2026-12-17");
  assert.deepEqual(got, { a: { total: 0, items: [] }, b: { total: 0, items: [] } });
});

test("홈 위쪽 막대의 오늘", () => {
  assert.equal(dateText("2026-12-18"), "12월 18일");
  assert.equal(dateText("2027-01-05"), "1월 5일");
});
