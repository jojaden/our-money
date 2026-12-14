import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// ds/*.tsx 를 가짜 React(훅 저장소 + 요소 트리)로 실행한다. 실제 DOM 없이 접근성 속성과 중복 클릭 방지를 본다.
const Fragment = Symbol("Fragment");
const jsx = (type, props) => ({ type, props: props ?? {} });
const jsxRuntime = { jsx, jsxs: jsx, Fragment };

function load(file, requires = {}) {
  const source = readFileSync(new URL(`./ds/${file}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    require: (name) => {
      if (name === "react/jsx-runtime") return jsxRuntime;
      if (name in requires) return requires[name];
      throw new Error(`require ${name}`);
    },
  });
  return exports;
}

const logic = load("logic.ts");
const format = { num: (n) => new Intl.NumberFormat("ko-KR").format(Math.round(n)) };

/** 함수 부품을 끝까지 펼쳐 DOM 요소만 남긴다 */
function expand(el) {
  if (el === null || el === undefined || el === false || typeof el !== "object") return el;
  if (Array.isArray(el)) return el.map(expand);
  const { type, props } = el;
  if (typeof type === "function") return expand(type(props));
  const kids = props.children === undefined ? [] : [props.children].flat(Infinity).map(expand);
  return { type: type === Fragment ? "#fragment" : type, props, kids };
}
const find = (node, pred, out = []) => {
  if (!node || typeof node !== "object") return out;
  if (pred(node)) out.push(node);
  node.kids?.forEach((k) => find(k, pred, out));
  return out;
};
const text = (node) => (node && typeof node === "object" ? node.kids.map(text).join("") : node === null || node === undefined || node === false ? "" : String(node));

test("버튼 클래스는 옛 .btn 클래스를 그대로 낸다", () => {
  const cls = (o) => logic.buttonClasses(o);
  assert.equal(cls({}), "btn");
  assert.equal(cls({ variant: "tinted", size: "sm" }), "btn secondary sm");
  assert.equal(cls({ variant: "gray" }), "btn tonal");
  assert.equal(cls({ variant: "plain", size: "sm", className: "desk-only" }), "btn ghost sm desk-only");
  assert.equal(cls({ variant: "danger", size: "sm" }), "btn danger sm");
  assert.equal(cls({ size: "lg", block: true, className: "saved" }), "btn lg block saved");
});

test("기관 첫 글자: 앞 영문을 떼고, 영문뿐이면 그 첫 글자, 빈 이름은 빈 글자", () => {
  assert.equal(logic.institutionInitial("KB국민은행"), "국");
  assert.equal(logic.institutionInitial("SC"), "S");
  assert.equal(logic.institutionInitial("우체국"), "우");
  assert.equal(logic.institutionInitial("  iM뱅크 "), "뱅");
  assert.equal(logic.institutionInitial(""), "");
});

test("금액 묶음: 쉼표 뒤에서만 나뉜다", () => {
  assert.equal(logic.amountGroups("1,234,567,890").join("|"), "1|234|567|890");
  assert.equal(logic.amountGroups("999").join("|"), "999");
});

test("큰 금액은 쉼표 뒤에 <wbr>, 부호는 첫 묶음, 단위는 마지막 묶음에 붙는다", () => {
  const { BreakableAmount } = load("BreakableAmount.tsx", { react: { Fragment }, "@/lib/format": format, "./logic": logic });
  const tree = expand(BreakableAmount({ value: -1234567, sign: "−", unit: jsx("small", { children: "원" }) }));
  assert.equal(text(tree), "−1,234,567원");
  assert.equal(find(tree, (n) => n.type === "wbr").length, 2);
  const nb = find(tree, (n) => n.props.className === "nb");
  assert.equal(nb.length, 1);
  assert.equal(text(nb[0]), "567원");
  assert.equal(find(tree, (n) => n.type === "wbr").length, 2);
  assert.equal(text(expand(BreakableAmount({ value: 900 }))), "900");
});

test("PersonMark: 이름이 있으면 role=img, 없으면 장식, 개인은 -soft 바탕 + -ink 모양", () => {
  const { PersonMark } = load("PersonMark.tsx");
  const named = expand(PersonMark({ owner: "a", size: 24, label: "현빈" }));
  assert.equal(named.props.role, "img");
  assert.equal(named.props["aria-label"], "현빈");
  assert.equal(named.props["aria-hidden"], undefined);
  assert.equal(`${named.props.style.width}x${named.props.style.height}`, "24x24");

  const bare = expand(PersonMark({ owner: "b", size: 16 }));
  assert.equal(bare.props["aria-hidden"], true);
  assert.equal(bare.props.role, undefined);

  const fills = find(bare, (n) => n.props.fill).map((n) => n.props.fill);
  assert.equal(fills.join(" "), "var(--person-b-soft) var(--person-b-ink) var(--person-b-ink)");
  // 밝은 --person-b 는 라이트에서 바탕과 3:1 이 안 돼 모양에 쓰지 않는다
  assert.ok(!fills.includes("var(--person-b)"));
});

test("PersonMark 공동: 같은 정사각형 안에 a 가 왼쪽 위, b 가 오른쪽 아래(위)", () => {
  const { PersonMark } = load("PersonMark.tsx");
  const joint = expand(PersonMark({ owner: "joint", size: 40 }));
  assert.equal(joint.props.viewBox, "0 0 40 40");
  const fills = find(joint, (n) => n.props.fill).map((n) => n.props.fill);
  assert.ok(fills.includes("var(--person-a-soft)") && fills.includes("var(--person-b-soft)"));
  assert.ok(fills.indexOf("var(--person-a-soft)") < fills.indexOf("var(--person-b-soft)"));
  const groups = find(joint, (n) => n.type === "g").map((n) => n.props.transform);
  const d = 40 * 0.62;
  assert.equal(groups[0], `translate(0 0) scale(${d / 24})`);
  assert.equal(groups[1], `translate(${40 - d} ${40 - d}) scale(${d / 24})`);
  const ring = find(joint, (n) => n.type === "circle" && String(n.props.fill).includes("--mark-ring"));
  assert.equal(ring.length, 1);
  assert.equal(ring[0].props.r, d / 2 + 1.5);
});

test("InstitutionLogo: 장식이고, 로고 없는 기관은 첫 글자, 이름 없고 owner 있으면 사람 표시만", () => {
  const institutions = { logoOf: (n) => (n.includes("신한") ? "/inst/shinhan.png" : null) };
  const { PersonMark } = load("PersonMark.tsx");
  const { InstitutionLogo } = load("InstitutionLogo.tsx", { "@/lib/institutions": institutions, "./PersonMark": { PersonMark }, "./logic": logic });
  const withLogo = expand(InstitutionLogo({ name: "신한은행", size: 28 }));
  assert.equal(withLogo.props["aria-hidden"], "true");
  assert.equal(find(withLogo, (n) => n.type === "img").length, 1);
  assert.equal(find(withLogo, (n) => n.type === "img")[0].props.alt, "");

  const initial = expand(InstitutionLogo({ name: "KB국민은행", size: 36 }));
  assert.equal(find(initial, (n) => n.type === "img").length, 0);
  assert.equal(text(initial), "국");

  const corner = expand(InstitutionLogo({ name: "신한은행", size: 28, owner: "a" }));
  assert.equal(find(corner, (n) => n.type === "svg").length, 1);

  const bare = expand(InstitutionLogo({ name: "", size: 28, owner: "b" }));
  assert.equal(find(bare, (n) => n.type === "img").length, 0);
  assert.equal(find(bare, (n) => n.type === "svg").length, 1);
  assert.equal(find(bare, (n) => n.type === "svg")[0].props.style.width, 24);

  assert.equal(text(expand(InstitutionLogo({ name: "", size: 18 }))), "");
});

test("Badge: 개수는 글, 알림 개수는 9+ 로 줄여 장식, 점은 이름이 있을 때만 읽힌다", () => {
  const { Badge } = load("Badge.tsx");
  assert.equal(text(expand(Badge({ count: 12 }))), "12");
  const alert = expand(Badge({ count: 12, max: 9, variant: "alert" }));
  assert.equal(text(alert), "9+");
  assert.equal(alert.props["aria-hidden"], "true");
  const dot = expand(Badge({ dot: true, label: "플랜 있음" }));
  assert.equal(dot.props.role, "img");
  assert.equal(dot.props["aria-label"], "플랜 있음");
  assert.equal(expand(Badge({ dot: true })).props["aria-hidden"], "true");
});

test("Divider 는 늘 장식이다", () => {
  const { Divider } = load("Divider.tsx");
  for (const p of [{}, { inset: true }, { vertical: true }]) assert.equal(expand(Divider(p)).props["aria-hidden"], "true");
  assert.equal(expand(Divider({ vertical: true })).props.className, "divider v");
});

test("Skeleton: 바깥만 status, 조각은 장식, 개수만큼", () => {
  const { Skeleton } = load("Skeleton.tsx");
  const rows = expand(Skeleton({ label: "불러오는 중" }));
  assert.equal(rows.props.role, "status");
  assert.equal(rows.props["aria-label"], "불러오는 중");
  assert.equal(rows.props.className, "skeleton-rows");
  assert.equal(find(rows, (n) => n.props.className === "skeleton-row").length, 3);
  assert.ok(find(rows, (n) => n.props.className === "skeleton-row").every((n) => n.props["aria-hidden"] === "true"));
  assert.equal(find(expand(Skeleton({ variant: "text", count: 2, label: "x" })), (n) => String(n.props.className).startsWith("sk sk-text")).length, 2);
});

// 훅 저장소만 흉내 낸 Button 실행기
function buttonHarness(extra = {}) {
  const slots = [];
  let cursor = 0;
  let effect;
  const react = {
    useState(init) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = init;
      return [slots[i], (v) => { slots[i] = v; }];
    },
    useRef(init) {
      const i = cursor++;
      return slots[i] ?? (slots[i] = { current: init });
    },
    useEffect(fn) { effect = fn; },
  };
  const { Button, IconButton } = load("Button.tsx", { react, "./Icon": { Icon: () => null }, "./logic": logic, ...extra });
  return {
    render(props) { cursor = 0; return expand(Button(props)); },
    mount() { return effect?.(); },
    IconButton,
  };
}
const click = () => ({ prevented: false, preventDefault() { this.prevented = true; } });

test("Promise 를 돌려주는 onClick 은 끝날 때까지 aria-disabled 이고 두 번째 클릭은 무시한다", async () => {
  const h = buttonHarness();
  let calls = 0;
  let finish;
  const onClick = () => { calls++; return new Promise((r) => (finish = r)); };
  let tree = h.render({ onClick, children: "저장" });
  h.mount();
  assert.equal(tree.props["aria-disabled"], undefined);
  tree.props.onClick(click());
  tree.props.onClick(click());
  assert.equal(calls, 1);
  tree = h.render({ onClick, children: "저장" });
  assert.equal(tree.props["aria-disabled"], true);
  assert.equal(tree.props["aria-busy"], true);
  assert.equal(tree.props.disabled, undefined);
  const second = click();
  tree.props.onClick(second);
  assert.equal(second.prevented, true);
  assert.equal(calls, 1);
  finish();
  await new Promise((r) => setTimeout(r, 0));
  tree = h.render({ onClick, children: "저장" });
  assert.equal(tree.props["aria-disabled"], undefined);
  tree.props.onClick(click());
  assert.equal(calls, 2);
});

test("loading 이면 클릭을 무시하고 글은 DOM 에 남는다(접근 가능한 이름 유지)", () => {
  const h = buttonHarness();
  let calls = 0;
  const tree = h.render({ loading: true, onClick: () => { calls++; }, children: "저장" });
  assert.equal(tree.props["aria-disabled"], true);
  const e = click();
  tree.props.onClick(e);
  assert.equal(calls, 0);
  assert.equal(e.prevented, true);
  assert.equal(text(find(tree, (n) => n.props.className === "bt-face")[0]), "저장");
  assert.equal(find(tree, (n) => n.props.className === "bt-spin").length, 1);
});

test("평소에는 글이 button 바로 아래에 있고 묶음(.bt-face)은 처리 중에만 생긴다", () => {
  const h = buttonHarness();
  const idle = h.render({ children: "월간·연간 돌아보기" });
  assert.equal(find(idle, (n) => n.props.className === "bt-face").length, 0);
  assert.equal(idle.kids.map(text).join(""), "월간·연간 돌아보기");
});

test("동기 onClick 은 처리 중으로 바뀌지 않고, 실패한 Promise 도 잠금을 푼다", () => {
  const h = buttonHarness();
  let tree = h.render({ onClick: () => {}, children: "확인" });
  tree.props.onClick(click());
  tree = h.render({ onClick: () => {}, children: "확인" });
  assert.equal(tree.props["aria-busy"], undefined);

});

test("거절된 Promise: 거절 전에는 잠겨 있고, 거절이 끝나면 풀려 다음 클릭을 받는다(오류는 다시 던진다)", async () => {
  const h = buttonHarness();
  let calls = 0;
  let reject;
  const rethrown = [];
  // Button 이 거절을 다시 던져 생기는 거절은 여기서 받아 미처리 거절 경고를 막는다
  const onClick = () => {
    calls++;
    const deferred = new Promise((_, rej) => (reject = rej));
    return { then: (ok, fail) => deferred.then(ok, fail).catch((err) => rethrown.push(err)) };
  };
  let tree = h.render({ onClick, children: "확인" });
  tree.props.onClick(click());
  tree = h.render({ onClick, children: "확인" });
  assert.equal(tree.props["aria-busy"], true);
  const blocked = click();
  tree.props.onClick(blocked);
  assert.equal(blocked.prevented, true);
  assert.equal(calls, 1);

  reject(new Error("x"));
  await new Promise((r) => setTimeout(r, 0));
  tree = h.render({ onClick, children: "확인" });
  assert.equal(tree.props["aria-busy"], undefined);
  assert.equal(tree.props["aria-disabled"], undefined);
  assert.equal(rethrown.length, 1);
  assert.equal(rethrown[0].message, "x");
  tree.props.onClick(click());
  assert.equal(calls, 2);
});

test("type 기본은 button, 아이콘 단독 버튼은 label 이 aria-label 이 된다", () => {
  const h = buttonHarness();
  assert.equal(h.render({ children: "a" }).props.type, "button");
  assert.equal(h.render({ type: "submit", children: "a" }).props.type, "submit");
  const icon = expand(h.IconButton({ icon: () => null, label: "닫기" }));
  assert.equal(icon.props["aria-label"], "닫기");
  assert.equal(icon.props.className, "iconbtn");
});
