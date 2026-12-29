import "./testImports.mjs";
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
const { OUTBOX_KEY, closeOutbox, readOutbox, saveOutbox } = await import("./outbox.ts");

const box = new Map();
globalThis.localStorage = {
  getItem: (k) => box.get(k) ?? null,
  setItem: (k, v) => void box.set(k, String(v)),
  removeItem: (k) => void box.delete(k),
};
const A = "a@example.com";
const B = "b@example.com";
beforeEach(() => box.clear());

test("보관한 저장은 만든 계정에게만 돌려준다", () => {
  saveOutbox([{ seq: 1, email: A }, { seq: 2, email: B }]);
  assert.deepEqual(readOutbox(A).map((p) => p.seq), [1]);
  assert.deepEqual(readOutbox(B).map((p) => p.seq), [2]);
});

test("다른 계정 것만 있으면 지운다", () => {
  saveOutbox([{ seq: 1, email: A }]);
  assert.deepEqual(readOutbox(B), []);
  assert.equal(box.has(OUTBOX_KEY), false);
});

test("깨진 보관함은 빈 것으로 본다", () => {
  box.set(OUTBOX_KEY, "{");
  assert.deepEqual(readOutbox(A), []);
});

// closeOutbox 는 되돌릴 수 없어 마지막에 둔다
test("로그아웃을 시작한 뒤에 끝난 저장은 보관함을 되살리지 않는다", () => {
  saveOutbox([{ seq: 1, email: A }, { seq: 2, email: A }]);
  closeOutbox();
  saveOutbox([{ seq: 2, email: A }]);
  assert.equal(box.has(OUTBOX_KEY), false);
});
