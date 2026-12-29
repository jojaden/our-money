import "./testImports.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
const { versionLabel } = await import("./native.ts");

test("앱과 화면의 버전이 다를 때만 둘 다 보인다", () => {
  assert.equal(versionLabel("1.3.4", "Mozilla/5.0"), "버전 1.3.4");
  assert.equal(versionLabel("1.3.4", "Mozilla/5.0 OurMoneyApp/1.3.4 OurMoneyCan/ics"), "버전 1.3.4");
  assert.equal(versionLabel("1.3.4", "Mozilla/5.0 OurMoneyApp/1.3.3 OurMoneyCan/ics"), "앱 버전 1.3.3 · 화면 버전 1.3.4");
});
