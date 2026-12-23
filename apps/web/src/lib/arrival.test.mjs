import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
const { justArrived, markArrival } = await import("./fresh.ts");
const { announcesSpend } = await import("./partner.ts");

test("실시간으로 막 들어온 줄만 잠깐 '방금 도착'이다 — 만든 시각과 상관없다", () => {
  assert.equal(justArrived("x", 1000), false);
  markArrival("x", 1000);
  assert.equal(justArrived("x", 1000), true);
  assert.equal(justArrived("x", 1400), true);
  assert.equal(justArrived("x", 1500), false);
  assert.equal(justArrived("y", 1000), false);
});

const row = (over) => ({ id: "s", created_by: "b", owner: "joint", source: "manual", ...over });

test("상대의 공동 지출은 눈에 띄게 들어오고, 용돈 지출은 '알려 주기'를 켠 기기에서만", () => {
  assert.equal(announcesSpend(row(), "a", false), true);
  assert.equal(announcesSpend(row({ source: "notification" }), "a", false), true);
  assert.equal(announcesSpend(row({ owner: "b" }), "a", false), false);
  assert.equal(announcesSpend(row({ owner: "b" }), "a", true), true);
  assert.equal(announcesSpend(row({ owner: "b", source: "notification" }), "a", true), false);
});

test("내가 적은 것, 적은 사람을 모르는 것, 가져오기로 한꺼번에 들어온 것은 아니다", () => {
  assert.equal(announcesSpend(row({ created_by: "a" }), "a", true), false);
  assert.equal(announcesSpend(row({ created_by: undefined }), "a", true), false);
  assert.equal(announcesSpend(row({ source: "import" }), "a", true), false);
});
