import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// 실제 겹 화면 훅을 실행하고 컴포넌트마다 ref와 effect 수명을 따로 둔다.
function sheetHarness() {
  const listeners = new Map();
  const entries = [{ __NA: true }];
  let at = 0;
  let current;
  const dispatch = (type, event) => {
    for (const [fn, listener] of [...listeners]) {
      if (listener.type !== type) continue;
      if (listener.options?.once) listeners.delete(fn);
      fn(event);
      if (event?.stopped) break;
    }
  };
  const window = {
    history: {
      get state() { return entries[at]; },
      pushState(state) { entries.splice(at + 1); entries.push(state); at++; },
      back() { this.go(-1); },
      go(offset) {
        at += offset;
        dispatch("popstate");
      },
    },
    addEventListener: (type, fn, options) => listeners.set(fn, { type, options }),
    removeEventListener: (_, fn) => listeners.delete(fn),
  };
  const react = {
    useRef(value) {
      const i = current.cursor++;
      return current.refs[i] ?? (current.refs[i] = { current: value });
    },
    useLayoutEffect(fn) { current.layoutEffect = fn; },
    useEffect(fn, deps) { current.nextEffect = { fn, deps }; },
  };
  const source = readFileSync(new URL("./ds/Layer.tsx", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
  const exports = {};
  runInNewContext(outputText, { exports, window, setTimeout, queueMicrotask, require: (name) => name === "react" ? react : {} });
  const makeLayer = () => {
    const state = { refs: [], cursor: 0, layoutEffect: null, nextEffect: null, effect: null, cleanup: null };
    return {
      render(open, onClose, onEscape) {
        state.cursor = 0;
        current = state;
        exports.useBackToClose(open, onClose, onEscape);
        state.layoutEffect();
        const next = state.nextEffect;
        if (next.deps.every((dep, i) => dep === state.effect?.deps[i])) return;
        state.cleanup?.();
        state.effect = next;
        state.cleanup = next.fn();
      },
      restartEffect() { state.cleanup?.(); state.cleanup = state.effect.fn(); },
      dispose() { state.cleanup?.(); },
    };
  };
  return {
    ...makeLayer(),
    makeLayer,
    escape(repeat = false) {
      const event = {
        key: "Escape", repeat, defaultPrevented: false, stopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopImmediatePropagation() { this.stopped = true; },
      };
      dispatch("keydown", event);
      return event;
    },
    afterSheet: exports.afterSheet,
    window, entries, listeners,
  };
}

test("열린 날짜·일정 시트의 effect를 재설치해도 뒤로 한 번이면 닫힌다", async () => {
  const h = sheetHarness();
  const closed = [];
  h.render(true, (open) => closed.push(open));
  h.restartEffect();
  await Promise.resolve();
  assert.equal(h.entries.length, 2);
  assert.equal(h.listeners.size, 1);
  assert.equal(h.window.history.state.layers.length, 1);
  h.window.history.back();
  assert.deepEqual(closed, [false]);
  assert.equal(h.window.history.state.sheet, undefined);
  h.dispose();
  assert.equal(h.listeners.size, 0);
});

test("열린 상태에서 함수를 바꾸면 기록을 더 쌓지 않고 최신 닫기 함수를 실행한다", () => {
  const h = sheetHarness();
  const calls = [];
  h.render(true, () => calls.push("이전 뒤로"), () => calls.push("이전 Escape"));
  h.render(true, () => calls.push("최신 뒤로"), () => calls.push("최신 Escape"));
  assert.equal(h.window.history.state.layers.length, 1);
  h.escape();
  h.window.history.back();
  assert.deepEqual(calls, ["최신 Escape", "최신 뒤로"]);
  h.dispose();
});

test("ui.tsx의 글자 탭은 선택 상태를 읽고 기존 값 변경 함수를 호출한다", () => {
  const source = readFileSync(new URL("./ui.tsx", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
  const exports = {};
  const jsx = (type, props) => ({ type, props });
  runInNewContext(outputText, {
    exports,
    require: (name) => name === "react/jsx-runtime" ? { jsx, jsxs: jsx } : {},
  });
  const calls = [];
  const tabs = exports.TextTabs({
    value: "month",
    options: [{ value: "month", label: "월간" }, { value: "year", label: "연간" }],
    label: "보기 단위",
    onChange: (value) => calls.push(value),
  });
  assert.equal(tabs.props["aria-label"], "보기 단위");
  const [month, year] = tabs.props.children;
  assert.equal(month.props["aria-pressed"], true);
  assert.equal(year.props["aria-pressed"], false);
  year.props.onClick();
  assert.deepEqual(calls, ["year"]);
});

test("Money 는 쉼표 뒤에 <wbr>를 두고 부호는 첫 묶음, 원은 마지막 묶음에 붙인다", () => {
  const source = readFileSync(new URL("./ui.tsx", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
  const exports = {};
  const jsx = (type, props) => ({ type, props });
  const react = { useState: (v) => [v, () => {}], useRef: (v) => ({ current: v }), useEffect: () => {} };
  const format = { num: (n) => new Intl.NumberFormat("ko-KR").format(Math.round(n)) };
  runInNewContext(outputText, {
    exports,
    Intl,
    require: (name) => (name === "react/jsx-runtime" ? { jsx, jsxs: jsx } : name === "react" ? react : name === "@/lib/format" ? format : {}),
  });
  const flat = (node) => [node].flat(Infinity).flatMap((n) => (n && typeof n === "object" ? [n, ...flat(n.props.children ?? [])] : []));
  const textOf = (node) => [node].flat(Infinity).map((n) => (n && typeof n === "object" ? textOf(n.props.children ?? "") : n ?? "")).join("");
  const big = exports.Money({ value: -1234567 });
  assert.equal(textOf(big), "−1,234,567원");
  assert.equal(flat(big).filter((n) => n.type === "wbr").length, 2);
  const nb = flat(big).find((n) => n.props.className === "nb");
  assert.equal(textOf(nb), "567원");
  const small = exports.Money({ value: 900, sign: true });
  assert.equal(textOf(small), "+900원");
  assert.equal(flat(small).filter((n) => n.type === "wbr").length, 0);
  assert.equal(textOf(exports.Money({ value: null })), "–");
});

test("날짜 패널을 닫은 뒤 기록을 정리하고 일정 입력을 연다", async () => {
  const h = sheetHarness();
  h.render(true, () => {});
  let stateWhenEditing;
  h.afterSheet(() => { stateWhenEditing = h.window.history.state; });
  h.render(false, () => {});
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(stateWhenEditing.sheet, undefined);
  assert.equal(stateWhenEditing.__NA, true);
  h.render(true, () => {});
  assert.equal(h.window.history.state.layers.length, 1);
  h.dispose();
});

test("Escape는 포털을 연 겹 위의 시트만 닫고 키를 누르고 있어도 아래 겹을 닫지 않는다", async () => {
  const h = sheetHarness();
  const upper = h.makeLayer();
  const closed = [];
  h.render(true, () => closed.push("아래 뒤로"), () => closed.push("아래 Escape"));
  upper.render(true, () => closed.push("위 뒤로"), () => {
    closed.push("위 Escape");
    upper.render(false, () => {});
  });
  assert.equal(h.escape().stopped, true);
  await Promise.resolve();
  assert.equal(h.window.history.state.layers.length, 1);
  h.escape(true);
  assert.deepEqual(closed, ["위 Escape"]);
  h.escape();
  assert.deepEqual(closed, ["위 Escape", "아래 Escape"]);
  h.dispose();
});

test("여러 단계가 있는 입력 시트를 닫으면 기록을 한 번에 정리하고 아래 겹은 열린다", async () => {
  const h = sheetHarness();
  const sheet = h.makeLayer();
  const step = h.makeLayer();
  const closed = [];
  h.render(true, () => closed.push("아래 닫힘"), () => closed.push("아래 Escape"));
  sheet.render(true, () => closed.push("시트 뒤로"), () => {
    closed.push("시트 Escape");
    sheet.render(false, () => {});
    step.render(false, () => {});
  });
  step.render(true, () => closed.push("단계 뒤로"));
  h.escape();
  await Promise.resolve();
  assert.deepEqual(closed, ["시트 Escape"]);
  assert.equal(h.window.history.state.layers.length, 1);
  h.dispose();
});

test("열린 상세가 직접 사라져도 그 기록만 지운다", async () => {
  const h = sheetHarness();
  const upper = h.makeLayer();
  const closed = [];
  h.render(true, () => closed.push("아래 뒤로"));
  upper.render(true, () => closed.push("위 뒤로"));
  upper.dispose();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(h.window.history.state.layers.length, 1);
  assert.deepEqual(closed, []);
  h.dispose();
});

const elementJsx = (type, props) => ({ type, props: props ?? {} });
const elementRuntime = { jsx: elementJsx, jsxs: elementJsx, Fragment: "fragment" };

function loadTsx(file, requires, globals) {
  const source = readFileSync(new URL(file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    ...globals,
    require: (name) => {
      if (name === "react/jsx-runtime") return elementRuntime;
      if (name in requires) return requires[name];
      throw new Error(`require ${name}`);
    },
  });
  return exports;
}
const nodes = (node) => [node].flat(Infinity).flatMap((n) => (n && typeof n === "object" ? [n, ...nodes(n.props?.children ?? [])] : []));

/** ds/Sheet 를 가짜 DOM 으로 실행해 초점이 어디로 가는지 본다 */
function focusHarness() {
  const focused = [];
  class HTMLElement {
    constructor(name, { dataset = {}, closest = {}, find = {} } = {}) {
      Object.assign(this, { name, dataset, around: closest, find, isConnected: true });
    }
    closest(selector) { return this.around[selector] ?? null; }
    querySelector(selector) { return this.find[selector] ?? null; }
    focus() { focused.push(this.name); }
  }
  const clicks = [];
  const document = {
    body: {},
    activeElement: null,
    find: {},
    querySelector(selector) { return this.find[selector] ?? null; },
    addEventListener: (_, fn) => clicks.push(fn),
    removeEventListener: () => {},
  };
  const refs = [];
  const effects = [];
  const passive = [];
  let cursor = 0;
  const react = {
    useId: () => "id",
    useRef: (value) => refs[cursor++] ?? (refs[cursor - 1] = { current: value }),
    useLayoutEffect: (fn) => effects.push(fn),
    useEffect: (fn) => passive.push(fn),
  };
  const { Sheet } = loadTsx("./ds/Sheet.tsx", {
    react,
    "react-dom": { createPortal: (node) => node },
    "lucide-react": {},
    "./Icon": {},
    "./Button": {},
    vaul: { Drawer: { Root: "Root", Portal: "Portal", Overlay: "Overlay", Content: "Content", Title: "Title" } },
    "../Morph": { Morph: "Morph", still: () => true },
    "./Layer": { useBackToClose: () => {} },
  }, { document, HTMLElement, window: {}, CSS: { escape: (value) => value } });
  return {
    HTMLElement,
    document,
    focused,
    /** 열어서 초점 자리를 잡고, 닫힘의 onCloseAutoFocus 를 돌려준다 */
    open() {
      cursor = 0;
      effects.length = 0;
      const tree = Sheet({ open: true, onOpenChange: () => {}, title: "기록 수정", children: null });
      effects.forEach((fn) => fn());
      return nodes(tree).find((n) => n.type === "Content").props.onCloseAutoFocus;
    },
    /** 상세 판으로 열고, 판 요소를 붙인 뒤 바깥 누름 핸들러를 돌려준다 */
    openPane(element, props) {
      cursor = 0;
      const tree = Sheet({ open: true, title: "기록 수정", children: null, host: {}, ...props });
      nodes(tree).find((n) => n.props.role === "region").props.ref.current = element;
      [...effects, ...passive].forEach((fn) => fn());
      focused.length = 0;
      return clicks.at(-1);
    },
  };
}

test("다른 시트 안에서 연 시트는 뒤에 가려진 화면의 같은 줄로 초점을 보내지 않고 묶음 제목으로 돌아간다", () => {
  const h = focusHarness();
  const title = new h.HTMLElement("시트의 묶음 제목");
  const group = new h.HTMLElement("묶음", { find: { "[data-focus-title]": title } });
  const dialog = new h.HTMLElement("열린 시트");
  const opener = new h.HTMLElement("연 줄", { dataset: { row: "sp-1" }, closest: { "[data-focus-group]": group, '[role="dialog"]': dialog } });
  const behind = new h.HTMLElement("가려진 화면의 줄", { closest: { '[aria-hidden="true"]': {} } });
  h.document.activeElement = opener;
  const close = h.open();
  opener.isConnected = false; // 날짜를 고쳐 저장하면 그 줄이 시트의 목록에서 빠진다
  h.document.find['[data-row="sp-1"]'] = behind;
  close({ preventDefault: () => {} });
  assert.deepEqual(h.focused, ["시트의 묶음 제목"]);
});

test("시트 안의 줄과 묶음이 함께 사라지면 초점은 열려 있는 그 시트에 남는다", () => {
  const h = focusHarness();
  const title = new h.HTMLElement("사라진 묶음 제목");
  const group = new h.HTMLElement("묶음", { find: { "[data-focus-title]": title } });
  const dialog = new h.HTMLElement("열린 시트");
  const opener = new h.HTMLElement("연 줄", { dataset: { row: "sp-1" }, closest: { "[data-focus-group]": group, '[role="dialog"]': dialog } });
  h.document.activeElement = opener;
  const close = h.open();
  opener.isConnected = false;
  title.isConnected = false; // 그 사람의 마지막 줄이라 묶음째 빠진다
  close({ preventDefault: () => {} });
  assert.deepEqual(h.focused, ["열린 시트"]);
});

test("판에 적던 내용이 있으면 바깥 누름은 일을 하지 않고 판으로 초점을 옮긴 뒤 까닭을 알린다", () => {
  const h = focusHarness();
  const pane = new h.HTMLElement("판");
  const field = new h.HTMLElement("판의 입력칸");
  pane.contains = (el) => el === pane || el === field;
  const calls = [];
  const outside = h.openPane(pane, { keep: true, onBlocked: () => calls.push("알림"), onOpenChange: () => calls.push("닫힘") });
  const button = { focus: () => calls.push("버튼 초점"), click: () => calls.push("버튼 누름") };
  const press = () => {
    const event = {
      button: 0,
      target: { closest: () => button },
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation: () => {},
    };
    outside(event);
    return event;
  };
  h.document.activeElement = button;
  assert.equal(press().defaultPrevented, true);
  assert.deepEqual(h.focused, ["판"]);
  assert.deepEqual(calls, ["알림"]);
  h.document.activeElement = field; // 이미 판 안이면 초점을 옮기지 않는다
  press();
  assert.deepEqual(h.focused, ["판"]);
  assert.deepEqual(calls, ["알림", "알림"]);
});

test("화면에서 연 시트는 다시 만들어진 줄을 줄 이름으로 찾아 돌아간다", () => {
  const h = focusHarness();
  const opener = new h.HTMLElement("연 줄", { dataset: { row: "sp-1" } });
  h.document.activeElement = opener;
  const close = h.open();
  opener.isConnected = false; // 창 폭이 바뀌어 목록이 다시 마운트된다
  h.document.find['[data-row="sp-1"]'] = new h.HTMLElement("새 줄");
  close({ preventDefault: () => {} });
  assert.deepEqual(h.focused, ["새 줄"]);
});

/** 홈의 누름을 DOM 순서(문서의 캡처 → 누른 것의 onClick)대로 흘려본다 */
function dueHarness() {
  const calls = [];
  const clock = { now: 10_000 };
  const holds = new Set();
  const timers = [];
  const setTimeout = (fn, ms) => timers.push({ fn, at: clock.now + ms });
  const document = { addEventListener: (_, fn) => holds.add(fn), removeEventListener: (_, fn) => holds.delete(fn) };
  const names = (name) => name;
  const { HomeDue } = loadTsx("./HomeDue.tsx", {
    react: { useRef: (value) => ({ current: value }), useLayoutEffect: () => {} },
    "next/link": { default: names("Link") },
    "lucide-react": {},
    "@/lib/calc": { addMonths: () => "2026-01" },
    "@/lib/check": { taskHref: (key) => key },
    "@/lib/format": { num: (n) => String(n), monthLabel: (m) => m },
    "@/lib/home": { reviewValues: (_, s) => (s.category_id ? ["식비"] : null), reviewAsk: () => "분류를 골라 주세요" },
    "@/lib/repo": { upsertOp: (table, rows) => ({ table, rows }) },
    "@/lib/store": {
      useData: () => ({
        month: "2025-12",
        data: { categories: [] },
        batchResult: () => { calls.push("확인 저장"); return Promise.resolve("saved"); },
        latest: () => null,
        toast: () => {},
      }),
    },
    "./BudgetCard": { CardBillsRow: names("CardBillsRow") },
    "./ds/Icon": {},
    "./ds/ListRow": { ListRow: names("ListRow") },
    "./finish": loadTsx("./finish.ts", { "@/lib/check": {}, "@/lib/store": {} }, { document, window: { setTimeout } }),
    "./Morph": { Morph: names("Morph") },
    "./Shell": { useSheets: () => ({ openSpending: (s) => calls.push(`시트 ${s.id}`) }) },
    "./TaskRow": { TaskRow: names("TaskRow") },
    "./tasks": {},
    "./ui": { Money: names("Money") },
  }, { document, window: { setTimeout } });
  const task = { key: "t-1", kind: "transfer", toggle: async () => { calls.push("할 일 완료"); return false; } };
  const render = (reviews) => {
    const section = HomeDue({ due: { count: 2, rows: [{ kind: "review" }, { kind: "task", task }], early: [], reviews, bills: [] } });
    const review = nodes(section).find((n) => typeof n.type === "function" && n.type.name === "ReviewRow");
    const row = nodes(review.type(review.props));
    return {
      confirm: row.find((n) => n.props.className === "due-confirm"),
      link: row.find((n) => n.type === "ListRow" && n.props.href),
      check: { props: { onClick: () => nodes(section).find((n) => n.type === "TaskRow").props.task.toggle() } },
    };
  };
  const tap = (target, { area = "canvas" } = {}) => {
    for (const timer of timers.splice(0)) {
      if (timer.at <= clock.now) timer.fn();
      else timers.push(timer);
    }
    const event = {
      target: Object.assign(target, { closest: (selector) => (selector.split(", ").includes(`.${area}`) ? {} : null) }),
      currentTarget: { focus: () => {} },
      defaultPrevented: false,
      stopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.stopped = true; },
    };
    for (const hold of holds) hold(event);
    if (!event.stopped) target.props.onClick?.(event);
    return event;
  };
  return { calls, clock, render, tap };
}

const valued = { id: "c1", amount: 32500, category_id: "food", review: ["category"] };
const empty = { id: "n1", amount: 32500, category_id: null, review: ["category"] };
const canceled = { id: "x1", amount: 32500, category_id: "food", review: ["canceled"] };

test("확인 직후의 두 번째 누름은 값이 빈 다음 지출의 시트를 열지 않고, 잠시 뒤에는 연다", () => {
  const h = dueHarness();
  const first = h.render([valued, empty]);
  h.tap(first.confirm);
  h.clock.now += 120;
  const next = h.render([empty]);
  h.tap(next.confirm);
  assert.deepEqual(h.calls, ["확인 저장"]);
  h.clock.now += 700;
  h.tap(next.confirm);
  assert.deepEqual(h.calls, ["확인 저장", "시트 n1"]);
});

test("확인 직후의 두 번째 누름은 취소·중복 줄의 목록 링크를 따라가지 않는다", () => {
  const h = dueHarness();
  const first = h.render([valued, canceled]);
  h.tap(first.confirm);
  h.clock.now += 120;
  const next = h.render([canceled]);
  assert.equal(h.tap(next.link).defaultPrevented, true);
  h.clock.now += 700;
  assert.equal(h.tap(next.link).defaultPrevented, false);
});

test("확인 직후의 두 번째 누름은 초점이 옮겨 간 할 일을 끝내지 않는다", () => {
  const h = dueHarness();
  const view = h.render([valued]);
  h.tap(view.confirm);
  h.clock.now += 120;
  h.tap(view.check);
  assert.deepEqual(h.calls, ["확인 저장"]);
  h.clock.now += 700;
  h.tap(view.check);
  assert.deepEqual(h.calls, ["확인 저장", "할 일 완료"]);
});

test("확인 직후의 두 번째 누름은 그 자리에 밀려온 챙길 것 밖의 버튼(지난달 마감)도 누르지 않는다", () => {
  const h = dueHarness();
  const view = h.render([valued]);
  h.tap(view.confirm);
  const close = { props: { onClick: () => h.calls.push("지난달 마감") } };
  const undo = { props: { onClick: () => h.calls.push("되돌리기") } };
  const menu = { props: { onClick: () => h.calls.push("메뉴") } };
  h.clock.now += 120;
  h.tap(close);
  h.tap(undo, { area: "toasts" }); // 낮은 창에서는 방금 뜬 토스트가 누른 자리에 온다
  h.tap(menu, { area: "rail" });
  assert.deepEqual(h.calls, ["확인 저장", "메뉴"]);
  h.clock.now += 700;
  h.tap(close);
  h.tap(undo, { area: "toasts" });
  assert.deepEqual(h.calls, ["확인 저장", "메뉴", "지난달 마감", "되돌리기"]);
});

test("체크에서 저장이 거절되면 끝냈다고 알리지 않고, 되돌리기는 끝내기 전 기록으로 물린다", async () => {
  const calls = [];
  const before = { id: "t:1", amount: 100 };
  const store = {
    data: { checks: [before] }, today: "2025-12-17",
    upsert: (table, rows) => calls.push([table, rows]), remove: (table, ids) => calls.push([table, ids]),
    toast: (text, undo) => { calls.push(text); undo(); },
  };
  const document = { addEventListener() {}, removeEventListener() {}, querySelector: () => null };
  const { useFinish } = loadTsx("./finish.ts", {
    "@/lib/check": { doneText: () => "보냈어요", isMore: (t) => t.key.endsWith(":more") },
    "@/lib/store": { useData: () => store },
  }, { document, window: { setTimeout() {} }, CSS: { escape: (x) => x } });
  const finish = useFinish();
  assert.equal(await finish({ key: "t:2", toggle: async () => false }), false);
  assert.deepEqual(calls, []);
  await finish({ key: "t:2", toggle: async () => true });
  await finish({ key: "t:1:more", toggle: async () => true });
  // 다른 실행 공간에서 만든 배열이라 값만 견준다
  assert.equal(JSON.stringify(calls), JSON.stringify(["보냈어요", ["checks", ["t:2"]], "보냈어요", ["checks", [before]]]));
});
