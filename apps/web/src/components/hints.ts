"use client";

import { useEffect, useRef } from "react";
import { useData } from "@/lib/store";
import { useAnyLayerOpen } from "./ds/Layer";

/**
 * 숨은 몸짓(꾹 누르기)을 처음 한 번만 알려 준다 — 그 화면을 처음 쓸 때 토스트 하나, 기기에 본 것을 남긴다.
 * 꾹 누르기가 그 일의 유일한 길은 아니지만(HoldMenu·Arrange README), 모르면 쓰지 못한다.
 * yieldToLayers: 화면 자체의 몸짓을 알리는 안내(홈 카드 옮기기)는 시트가 열린 동안 띄우지 않는다. 뜬 뒤 시트가 열리면
 * 닫고, 화면을 연 동안 한 번만 본 것으로 치지 않아 시트를 닫은 뒤 다시 띄운다(시트 아래 버튼을 가렸다).
 * 안내대로 꾹 눌러 옮기기 모드(이것도 뒤로 가기로 닫히는 겹, data-arranging)로 들어갔으면 배운 것이라 다시 띄우지 않는다.
 */
export function useFirstHint(key: "hold" | "hold-pass" | "arrange", text: string, when = true, yieldToLayers = false) {
  const { toast, toasts, dismissToast } = useData();
  const layerOpen = useAnyLayerOpen();
  const blocked = yieldToLayers && layerOpen;
  const k = `our-money-hint:${key}`;
  const toastKey = `hint:${key}`;
  const shownId = toasts.find((t) => t.key === toastKey)?.id;
  const retried = useRef(false);

  useEffect(() => {
    if (!blocked) return;
    if (shownId !== undefined) dismissToast(shownId);
    if (document.documentElement.hasAttribute("data-arranging")) {
      try {
        localStorage.setItem(k, "1");
      } catch {}
      return;
    }
    if (shownId === undefined || retried.current) return;
    retried.current = true;
    try {
      localStorage.removeItem(k);
    } catch {}
  }, [blocked, shownId, dismissToast, k]);

  useEffect(() => {
    if (!when || blocked) return;
    try {
      if (localStorage.getItem(k) === "1") return;
    } catch {
      return;
    }
    // 화면이 자리 잡고 사람이 둘러본 뒤에
    const t = window.setTimeout(() => {
      try {
        localStorage.setItem(k, "1");
      } catch {}
      toast(text, undefined, { key: toastKey });
    }, 1200);
    return () => window.clearTimeout(t);
  }, [k, toastKey, text, when, blocked, toast]);
}
