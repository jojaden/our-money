import assert from "node:assert/strict";
import { test } from "node:test";
import { dotAt, faceAt, mod, releaseSpeed, releaseStep, settleAt, wrap, SETTLE_MS } from "./carousel.ts";

test("세 칸은 고리처럼 이어진다", () => {
  assert.equal(wrap(2, 3), -1);
  assert.equal(wrap(-2, 3), 1);
  assert.equal(wrap(0.4, 3), 0.4);
  assert.equal(mod(-1, 3), 2);
  assert.equal(mod(4, 3), 1);
});

test("선택한 칸은 제자리, 한 칸 옆은 78% 옆에서 8.5% 작고 안 보인다", () => {
  assert.deepEqual(faceAt(0, 0, 3), { shift: 0, scale: 1, opacity: 1, caption: -0 });
  const next = faceAt(1, 0, 3);
  assert.equal(next.shift, 78);
  assert.equal(next.scale, 0.915);
  assert.equal(next.opacity, 0);
  assert.equal(next.caption, -16);
  // 마지막 칸에서 다음으로 가면 첫 칸이 오른쪽에서 들어온다
  assert.equal(faceAt(0, 2, 3).shift, 78);
});

test("점은 선택에 가까울수록 늘어난다", () => {
  assert.deepEqual(dotAt(1, 1, 3), { stretch: 2.8, opacity: 0.86 });
  assert.deepEqual(dotAt(0, 1, 3), { stretch: 1, opacity: 0.22 });
  assert.equal(dotAt(1, 0.5, 3).stretch, 1.9);
});

test("23% 넘게 끌거나 빠르게 튕기면 한 칸, 아니면 제자리", () => {
  assert.equal(releaseStep(100, 390, 0), 1);
  assert.equal(releaseStep(-100, 390, 0), -1);
  assert.equal(releaseStep(60, 390, 0), 0);
  assert.equal(releaseStep(20, 390, 0.6), 1);
  assert.equal(releaseStep(-20, 390, -0.6), -1);
  assert.equal(releaseStep(200, 390, 1, true), 0);
});

test("멈췄다 떼면 튕김이 아니다", () => {
  assert.equal(releaseSpeed(0.8, 40), 0.8);
  assert.equal(releaseSpeed(0.8, 120), 0);
});

test("정착은 놓은 자리에서 출발해 460ms 에 목표에 닿고, 크게 넘지 않는다", () => {
  assert.ok(Math.abs(settleAt(0, 1, -0.4, 0) - 0.6) < 1e-9);
  assert.equal(settleAt(SETTLE_MS / 1000, 1, -0.4, 0), 1);
  let peak = 0;
  for (let ms = 0; ms < SETTLE_MS; ms += 4) peak = Math.max(peak, settleAt(ms / 1000, 1, -1, 4));
  assert.ok(peak > 1 && peak < 1.08, `넘침 ${peak}`);
});
