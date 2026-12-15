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
