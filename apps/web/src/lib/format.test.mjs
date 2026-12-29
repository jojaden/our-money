import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
const { numKo, yearsBefore } = await import("./format.ts");

test("좁은 자리 금액은 한국식 단위로 쓰되 반올림하지 않는다", () => {
  assert.equal(numKo(8_400), "8,400");
  assert.equal(numKo(130_000), "13만");
  assert.equal(numKo(132_000), "13만 2천");
  assert.equal(numKo(1_234_500), "123만 4,500");
  assert.equal(numKo(120_000_000), "1억 2,000만");
  assert.equal(numKo(100_000_500), "1억 500");
  assert.equal(numKo(100_005_000), "1억 5,000");
  assert.equal(numKo(103_003_000), "1억 300만 3천");
  assert.equal(numKo(-35_000), "−3만 5천");
  assert.equal(numKo(0), "0");
});

test("몇 년 전 날짜는 그해에 없는 날을 만들지 않는다", () => {
  assert.equal(yearsBefore("2026-12-29", 5), "2021-12-29");
  assert.equal(yearsBefore("2028-02-29", 5), "2023-03-01");
  assert.equal(yearsBefore("2028-02-29", 4), "2024-02-29");
});
