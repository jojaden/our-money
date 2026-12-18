import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
const { split, shareOf } = await import("./calc.ts");

test("비율 몫은 원 단위로 나누고 천·만 원 단위로 끊지 않는다", () => {
  assert.deepEqual(split(240_000, 0.55), { a: 132_000, b: 108_000 });
  assert.deepEqual(split(98_001, 0.5), { a: 49_001, b: 49_000 });
  const dec = { amount: 240_000, month: "2026-12", payer: "joint", funded_by: null };
  assert.equal(shareOf(dec, "a", 0.55), 132_000);
  assert.equal(shareOf(dec, "a", 0.55) + shareOf(dec, "b", 0.55), 240_000);
});
