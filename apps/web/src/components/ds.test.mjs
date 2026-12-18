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
const iconModule = load("Icon.tsx");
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
  assert.equal(fills.join(" "), "var(--person-b-soft) var(--person-b-ink)");
  // 밝은 --person-b 는 라이트에서 바탕과 3:1 이 안 돼 모양에 쓰지 않는다
  assert.ok(!fills.includes("var(--person-b)"));
  // 바탕 원 r=11.5 에 잉크색 1px 외곽선(투명도는 CSS .pm-ring), 32칸 머리 (16,12) r5 와 몸통을 0.75배로
  const ring = find(bare, (n) => n.props.className === "pm-ring")[0];
  assert.equal(`${ring.props.r} ${ring.props.stroke} ${ring.props.strokeWidth}`, "11.5 var(--person-b-ink) 1");
  const body = find(bare, (n) => n.type === "g" && n.props.transform === "scale(.75)")[0];
  const head = find(body, (n) => n.type === "circle")[0].props;
  assert.equal(`${head.cx} ${head.cy} ${head.r}`, "16 12 5");
  assert.equal(find(body, (n) => n.type === "path")[0].props.d, "M6 25C7 15 25 15 26 25Q16 33 6 25");
});

test("PersonMark 공동: 같은 정사각형 안에 a 가 왼쪽 위, b 가 오른쪽 아래(위)", () => {
  const { PersonMark } = load("PersonMark.tsx");
  const joint = expand(PersonMark({ owner: "joint", size: 40 }));
  assert.equal(joint.props.viewBox, "0 0 40 40");
  const fills = find(joint, (n) => n.props.fill).map((n) => n.props.fill);
  assert.ok(fills.includes("var(--person-a-soft)") && fills.includes("var(--person-b-soft)"));
  assert.ok(fills.indexOf("var(--person-a-soft)") < fills.indexOf("var(--person-b-soft)"));
  const groups = find(joint, (n) => n.type === "g" && n.props.transform.startsWith("translate")).map((n) => n.props.transform);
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

test("Tag 는 누르지 않는 span 이고 tone 에 맞는 옛 .pill 클래스를 낸다", () => {
  const { Tag } = load("Tag.tsx");
  const plain = expand(Tag({ children: "D-3" }));
  assert.equal(plain.type, "span");
  assert.equal(plain.props.className, "pill");
  assert.equal(plain.props.onClick, undefined);
  assert.equal(expand(Tag({ tone: "warning", children: "확인 필요" })).props.className, "pill warning");
  assert.equal(text(expand(Tag({ tone: "positive", children: "목표 달성" }))), "목표 달성");
});

test("Card 는 옛 .card 클래스를 앞에 두고 as 로 누르는 카드·움직이는 카드를 낸다", () => {
  const { Card, CardHeader } = load("Card.tsx");
  const plain = expand(Card({ children: "본문" }));
  assert.equal(plain.type, "div");
  assert.equal(plain.props.className, "card");
  const goal = expand(Card({ as: "button", type: "button", className: "goal-card", onClick: () => {}, children: "목표" }));
  assert.equal(goal.type, "button");
  assert.equal(goal.props.type, "button");
  assert.equal(goal.props.className, "card goal-card");
  const Morph = (props) => jsx("div", { ...props, "data-morph": true });
  const moving = expand(Card({ as: Morph, track: ":scope > *", children: "할 일" }));
  assert.equal(moving.props["data-morph"], true);
  assert.equal(moving.props.track, ":scope > *");
  assert.equal(moving.props.className, "card");

  const head = expand(CardHeader({ title: "한 일", id: "done-h", aside: jsx("span", { className: "aside", children: "3건" }) }));
  assert.equal(head.props.className, "card-head");
  assert.equal(head.kids[0].type, "h3");
  assert.equal(head.kids[0].props.id, "done-h");
  assert.equal(text(head), "한 일3건");
  assert.equal(expand(CardHeader({ title: "끝났어요", level: 2 })).kids[0].type, "h2");
});

test("ListRow: 앞 표시가 없으면 no-lead, href 면 링크, onClick 이면 버튼, 칸 순서는 앞·가운데·끝", () => {
  const Link = (props) => jsx("a", props);
  const { ListRow } = load("ListRow.tsx", { "next/link": { __esModule: true, default: Link } });
  const lead = jsx("i", { children: "앞" });
  const mid = jsx("div", { children: "제목" });
  const end = jsx("div", { className: "r", children: "1,000원" });
  const read = expand(ListRow({ lead, trail: end, children: mid }));
  assert.equal(read.type, "div");
  assert.equal(read.props.className, "row");
  assert.equal(text(read), "앞제목1,000원");

  const button = expand(ListRow({ onClick: () => {}, className: "fresh", "aria-expanded": true, children: mid, trail: end }));
  assert.equal(button.type, "button");
  assert.equal(button.props.type, "button");
  assert.equal(button.props.className, "row no-lead fresh");
  assert.equal(button.props["aria-expanded"], true);
  assert.equal(text(button), "제목1,000원");

  const link = expand(ListRow({ href: "/check", lead, children: mid }));
  assert.equal(link.type, "a");
  assert.equal(link.props.href, "/check");
  assert.equal(link.props.className, "row");
  assert.equal(expand(ListRow({ lead, className: "", children: mid })).props.className, "row");
  // lead={조건 && …} 이 false 여도 빈 앞 칸을 두지 않는다
  assert.equal(expand(ListRow({ lead: false, children: mid })).props.className, "row no-lead");
  // 분류 줄은 앞 표시가 없어도 no-lead 를 붙이지 않는다(no-lead 가 catrow 의 112px 금액 칸을 덮는다)
  assert.equal(expand(ListRow({ variant: "catrow", children: mid, trail: end })).props.className, "row catrow");
  assert.equal(expand(ListRow({ variant: "catrow", lead, children: mid, trail: end })).props.className, "row catrow icon");
});

test("Disclosure: 상태를 aria-expanded 와 글로 알리고, clip 은 미리 보기 글만 자른다", () => {
  const { Disclosure } = load("Disclosure.tsx", { "lucide-react": { ChevronDown: () => jsx("svg", { "aria-hidden": "true" }) }, "./Icon": iconModule });
  let flips = 0;
  const closed = expand(Disclosure({ open: false, onToggle: () => flips++, more: "보기", ruled: true, className: "others", children: "끝낸 4건" }));
  assert.equal(closed.type, "button");
  assert.equal(closed.props.type, "button");
  assert.equal(closed.props["aria-expanded"], false);
  assert.equal(closed.props.className, "fold-row ruled others");
  assert.equal(text(closed), "끝낸 4건보기");
  closed.props.onClick();
  assert.equal(flips, 1);
  const open = expand(Disclosure({ open: true, onToggle: () => {}, children: "항목 3개" }));
  assert.equal(open.props.className, "fold-row");
  assert.equal(text(open), "항목 3개접기");
  assert.equal(find(open, (n) => n.props.className === "fold-t").length, 1);
  assert.equal(find(expand(Disclosure({ open: false, onToggle: () => {}, clip: true, children: "월세 · 관리비 외 5개" })), (n) => n.props.className === "fold-t clip").length, 1);
  assert.equal(text(expand(Disclosure({ open: false, onToggle: () => {}, children: "자세히" }))), "자세히펼치기");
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
  const close = expand(h.IconButton({ icon: () => null, label: "닫기", variant: "close", className: "sheet-close" }));
  assert.equal(close.props.className, "cal-close sheet-close");
  assert.equal(expand(h.IconButton({ icon: () => null, label: "추가", variant: "glass" })).props.className, "glass-btn");
});

test("금액 입력은 빈 값·0원·부호·쉼표가 든 붙여넣기를 구분한다", () => {
  assert.equal(logic.parseAmount(""), null);
  assert.equal(logic.parseAmount("0"), 0);
  assert.equal(logic.parseAmount("1,010,000 원"), 1_010_000);
  assert.equal(logic.parseAmount("−1,000원"), -1_000);
  assert.equal(logic.parseAmount("12.50"), undefined);
  assert.equal(logic.parseAmount("12만원"), undefined);
});

test("DB 한도는 경계값을 받아들이고, 초과 입력을 한도 금액으로 바꾸지 않는다", () => {
  for (const [max, min] of [[logic.MAX_SPENDING, 1], [logic.MAX_AMOUNT, 0], [logic.MAX_GOAL, 0]]) {
    assert.equal(logic.amountError(min, max, min), null);
    assert.equal(logic.amountError(max, max, min), null);
    assert.equal(logic.parseAmount(String(max + 1)), max + 1);
    assert.ok(logic.amountError(max + 1, max, min));
    assert.ok(logic.amountError(min - 1, max, min));
    assert.ok(logic.amountError(logic.parseAmount("9".repeat(400)), max, min));
  }
});

test("라디오 묶음은 화살표로 순환하고 Home·End로 첫째·마지막 보기로 간다", () => {
  assert.equal(logic.radioIndex("ArrowLeft", 0, 3), 2);
  assert.equal(logic.radioIndex("ArrowDown", 2, 3), 0);
  assert.equal(logic.radioIndex("Home", 1, 3), 0);
  assert.equal(logic.radioIndex("End", 1, 3), 2);
  assert.equal(logic.radioIndex("ArrowRight", -1, 3), null);
  assert.equal(logic.radioIndex("Tab", 1, 3), null);
});

test("Input은 도움말과 오류를 함께 읽고, 지우기 버튼에 이름을 준다", () => {
  const { Input } = load("Input.tsx", { react: { useRef: () => ({ current: null }) }, "lucide-react": { X: () => null }, "./Icon": iconModule });
  let cleared = false;
  const tree = expand(Input({ id: "memo", value: "장보기", "aria-describedby": "hint", error: "err", clear: { label: "메모 지우기", onClear: () => { cleared = true; } } }));
  const [field] = find(tree, (n) => n.type === "input");
  assert.equal(field.props["aria-invalid"], true);
  assert.equal(field.props["aria-describedby"], "hint err");
  const [button] = find(tree, (n) => n.type === "button");
  assert.equal(button.props["aria-label"], "메모 지우기");
  button.props.onClick();
  assert.equal(cleared, true);
  const empty = expand(Input({ value: "", clear: { label: "메모 지우기", onClear() {} } }));
  assert.equal(find(empty, (n) => n.type === "button")[0].props.hidden, true);
});

test("AmountInput은 미설정·0원·불러오는 중을 구분하고 숫자 자판을 요청한다", () => {
  const { Input } = load("Input.tsx", { react: { useRef: () => ({ current: null }) }, "lucide-react": { X: () => null }, "./Icon": iconModule });
  const { AmountInput } = load("AmountInput.tsx", { "@/lib/format": format, "./Input": { Input }, "./logic": logic });
  const values = [];
  const field = (props) => find(expand(AmountInput({ id: "amount", onChange: (value) => values.push(value), ...props })), (n) => n.type === "input")[0];
  assert.equal(field({ value: null }).props.value, "");
  assert.equal(field({ value: 0 }).props.value, "0");
  assert.equal(field({ value: -1_200 }).props.value, "-1,200");
  assert.equal(field({ value: 500, loading: true }).props.placeholder, "불러오는 중");
  assert.equal(field({ value: 500, loading: true }).props.value, "");
  assert.equal(field({ value: 500, loading: true }).props.disabled, true);
  assert.equal(field({ value: 500 }).props.inputMode, "numeric");
  assert.equal(field({ value: 500, "aria-describedby": "help" }).props["aria-describedby"], "help amount-unit");
  field({ value: 500 }).props.onChange({ target: { value: "100,000,001원" } });
  assert.deepEqual(values, [100_000_001]);
});

test("완료 체크와 스위치는 이름이 고정된 두 상태 컨트롤이다", () => {
  const { Checkbox } = load("Checkbox.tsx");
  const { Switch } = load("Switch.tsx");
  const check = expand(Checkbox({ on: true, label: "수도요금 완료", onToggle() {} }));
  assert.equal(check.props.role, "checkbox");
  assert.equal(check.props["aria-checked"], true);
  assert.equal(check.props.className, "check");
  const toggle = expand(Switch({ on: false, label: "D-day 세기", onChange() {} }));
  assert.equal(toggle.props.role, "switch");
  assert.equal(toggle.props["aria-checked"], false);
  assert.equal(toggle.props.className, "toggle");
});

test("달력 격자는 하루·한 주씩 움직이고 보이는 날짜 밖으로 나가지 않는다", () => {
  const move = (key, current, length = 35) => logic.calendarGridIndex(key, current, length);
  assert.equal(move("ArrowRight", 13), 14);
  assert.equal(move("ArrowLeft", 14), 13);
  assert.equal(move("ArrowDown", 13), 20);
  assert.equal(move("ArrowUp", 20), 13);
  assert.equal(move("Home", 13), 7);
  assert.equal(move("End", 13), 13);
  assert.equal(move("ArrowUp", 6), 6);
  assert.equal(move("ArrowLeft", 0), 0);
  assert.equal(move("ArrowRight", 34), 34);
  assert.equal(move("ArrowDown", 28), 28);
  assert.equal(move("End", 29, 32), 31);
  assert.equal(move("ArrowUp", -1), null);
  assert.equal(move("Enter", 12), null);
  assert.equal(move(" ", 12), null);
});

test("비동기 동작이 실패하면 안내는 한 번 띄우고 다시 누를 수 있다", async () => {
  const h = buttonHarness();
  let attempts = 0;
  const errors = [];
  const failure = new Error("실패");
  const props = {
    children: "가져오기",
    onClick: () => { attempts++; return Promise.reject(failure); },
    onActionError: (error) => errors.push(error),
  };
  const tree = h.render(props);
  tree.props.onClick(click());
  tree.props.onClick(click());
  assert.equal(attempts, 1);
  await Promise.resolve();
  assert.deepEqual(errors, [failure]);
  const again = h.render(props);
  assert.equal(again.props["aria-busy"], undefined);
  again.props.onClick(click());
  await Promise.resolve();
  assert.equal(attempts, 2);
  assert.deepEqual(errors, [failure, failure]);
});

function loadToastStore() {
  const source = readFileSync(new URL("../lib/store.tsx", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    require: (name) => name === "react" ? { createContext: () => ({}) } : {},
  });
  return exports;
}

test("일반 알림을 연속으로 띄워도 확인하지 않은 오류는 남는다", () => {
  const { appendToast, finishQueuedToasts } = loadToastStore();
  const retained = { id: 4, text: "확인해야 하는 오류", error: true };
  let queue = [retained];
  for (let id = 10; id < 14; id++) {
    queue = appendToast(queue, { id, text: "일반 안내" });
  }
  assert.deepEqual(Array.from(queue, (item) => item.id), [4, 12, 13]);
  assert.equal(finishQueuedToasts(queue, 1, 14)[0], retained);
});

test("대기 저장이 전송되면 안내를 교체하고 되돌리기와 다른 오류 알림은 유지한다", () => {
  const { finishQueuedToasts } = loadToastStore();
  let undone = 0;
  const error = { id: 5, text: "다른 저장은 하지 못했어요", error: true };
  const waiting = { id: 6, text: "11월 마감을 이 기기에 적어 뒀어요 · 연결되면 자동으로 보내요", queued: "11월을 마감했어요 · 저장을 보냈어요", undo: () => { undone++; } };
  const previous = { id: 7, text: "이전 저장을 보냈어요", key: "outbox-recovered" };
  const actual = finishQueuedToasts([error, waiting, previous], 1, 8);
  assert.equal(actual.length, 2);
  assert.equal(actual[0], error);
  assert.equal(actual[1].id, waiting.id);
  assert.equal(actual[1].queued, undefined);
  assert.equal(actual[1].text, waiting.queued);
  actual[1].undo();
  assert.equal(undone, 1);

  const expired = finishQueuedToasts([error], 2, 9);
  assert.equal(expired.length, 2);
  assert.equal(expired[1].text, "보내기를 기다리던 저장 2건을 보냈어요");
});
