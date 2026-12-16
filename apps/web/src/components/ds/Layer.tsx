"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";

/**
 * 안드로이드 뒤로가기로 시트를 닫는다. 열릴 때 기록을 하나 쌓고,
 * 뒤로가기(popstate)면 닫고, 화면에서 닫으면 쌓은 기록을 되돌린다.
 */
/** 열린 창마다 기록에 남기는 번호 — 겹쳐 연 창(상세 위의 시트)에서 뒤로 가기가 맨 위 하나만 닫게 */
let layerSeq = 0;
const escapeHandlers = new Map<number, () => void>();
const layers = () => (window.history.state?.layers ?? []) as number[];
const active = new Map<number, object>();
const activeListeners = new Set<() => void>();
const activeChanged = () => activeListeners.forEach((listener) => listener());
const inertLocks = new Map<HTMLElement, number>();
let pruneScheduled = false;
let pruning = false;

function pruneClosedLayers() {
  if (pruneScheduled || pruning) return;
  pruneScheduled = true;
  queueMicrotask(() => {
    pruneScheduled = false;
    const current = layers();
    let count = 0;
    while (count < current.length && !active.has(current[current.length - 1 - count])) count++;
    if (!count) return;
    pruning = true;
    window.addEventListener("popstate", () => {
      pruning = false;
      pruneClosedLayers();
    }, { once: true });
    if (count === 1) window.history.back();
    else window.history.go(-count);
  });
}

/**
 * 시트가 아닌 겹(지갑 상세·축하·달력 요약 창)이 열린 동안: 겹 바깥(겹의 조상마다 그 형제)을 inert 로 막아 Tab·화면 읽기가 뒤로 빠지지 않게 하고,
 * 닫히면 막은 것을 풀고 초점이 겹 안이나 BODY 에 남아 있으면 연 곳(열 때 초점이 있던 곳)으로 돌려준다.
 * 이미 inert 인 것은 건드리지 않고, 알림(토스트)은 막지 않는다(되돌리기를 누를 수 있게).
 */
export function useLayer(open: boolean, layer: React.RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = layer.current;
    if (!open || !el) return;
    const at = document.activeElement;
    const opener = at instanceof HTMLElement && at !== document.body && !el.contains(at) ? at : null;
    const made: HTMLElement[] = [];
    for (let n: HTMLElement = el; n.parentElement && n !== document.body; n = n.parentElement) {
      for (const sib of n.parentElement.children) {
        if (sib === n || !(sib instanceof HTMLElement) || sib.matches(".toasts, script, style")) continue;
        const locks = inertLocks.get(sib) ?? 0;
        if (!locks && sib.inert) continue;
        inertLocks.set(sib, locks + 1);
        sib.setAttribute("inert", "");
        made.push(sib);
      }
    }
    return () => {
      for (const s of made) {
        const locks = inertLocks.get(s) ?? 0;
        if (locks > 1) inertLocks.set(s, locks - 1);
        else {
          inertLocks.delete(s);
          s.removeAttribute("inert");
        }
      }
      const now = document.activeElement;
      if (opener?.isConnected && !opener.closest("[inert]") && (!now || now === document.body || el.contains(now))) opener.focus({ preventScroll: true });
    };
  }, [open, layer]);
}

export function useBackToClose(open: boolean, onOpenChange: (v: boolean) => void, onEscape?: () => void) {
  const idRef = useRef(0);
  const close = useRef(onOpenChange);
  const escape = useRef(onEscape);
  const handlesEscape = Boolean(onEscape);

  useLayoutEffect(() => {
    close.current = onOpenChange;
    escape.current = onEscape;
  }, [onOpenChange, onEscape]);

  useEffect(() => {
    const retire = (id: number) => {
      if (!id) return;
      active.delete(id);
      activeChanged();
      idRef.current = 0;
      pruneClosedLayers();
    };
    if (!open) {
      retire(idRef.current);
      return;
    }
    // StrictMode가 같은 열린 시트의 effect를 재설치해도 기록은 한 칸만 쌓는다.
    if (!idRef.current) {
      idRef.current = ++layerSeq;
      window.history.pushState({ ...window.history.state, sheet: true, layers: [...layers(), idRef.current] }, "");
    }
    const id = idRef.current;
    const registration = {};
    active.set(id, registration);
    activeChanged();
    const onPop = () => {
      // 위에 겹친 창의 기록만 빠졌으면 이 창은 그대로 둔다.
      pruneClosedLayers();
      if (!idRef.current || layers().includes(id)) return;
      idRef.current = 0;
      active.delete(id);
      activeChanged();
      close.current(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
      const last = layers().filter((layer) => escapeHandlers.has(layer)).at(-1);
      if (last !== id) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) escapeHandlers.get(id)?.();
    };

    window.addEventListener("popstate", onPop);
    if (handlesEscape) {
      escapeHandlers.set(id, () => escape.current?.());
      window.addEventListener("keydown", onKey, true);
    }
    return () => {
      window.removeEventListener("popstate", onPop);
      if (handlesEscape) {
        escapeHandlers.delete(id);
        window.removeEventListener("keydown", onKey, true);
      }
      // 조건 렌더링으로 열린 채 사라져도 기록을 지운다. React가 바로 다시 설치하면 같은 기록을 쓴다.
      queueMicrotask(() => {
        if (active.get(id) === registration) retire(id);
      });
    };
  }, [open, handlesEscape]);
}

const subscribeActive = (listener: () => void) => {
  activeListeners.add(listener);
  return () => {
    activeListeners.delete(listener);
  };
};
const anyActive = () => active.size > 0;
const noneOnServer = () => false;

/** 시트·창(뒤로 가기로 닫히는 겹)이 하나라도 열려 있는지 */
export function useAnyLayerOpen(): boolean {
  return useSyncExternalStore(subscribeActive, anyActive, noneOnServer);
}

/** 시트를 닫으며 다른 화면으로 갈 때: 시트가 쌓은 뒤로가기 기록이 빠진 다음에 옮긴다 (먼저 옮기면 그 뒤로가기가 새 화면을 되돌린다). 시트를 닫기 전에 부른다 */
export function afterSheet(fn: () => void) {
  if (window.history.state?.sheet) window.addEventListener("popstate", () => setTimeout(fn), { once: true });
  else fn();
}
