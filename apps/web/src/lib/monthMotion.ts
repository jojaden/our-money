import { flushSync } from "react-dom";
import { cssTimeMs, monthSwap } from "./motion";

/**
 * 달을 넘길 때 움직이는 것 — 머리(.page-head)는 제자리에 두고 그 아래 내용만.
 * 화면이 [data-month-slide] 로 따로 정해 두면 그것만 (달력: 요일 줄은 두고 날짜 칸만).
 * 손가락 끌기(Shell 의 PageMotion)와 넘기기 모션이 같은 대상을 쓴다.
 */
export function monthTargets(box: Element | null): HTMLElement[] {
  if (!box) return [];
  const marked = box.querySelectorAll<HTMLElement>("[data-month-slide]");
  if (marked.length) return [...marked];
  return ([...box.children] as HTMLElement[]).filter((c) => !c.classList.contains("page-head"));
}

/** 화면을 다시 만들지 않으므로(Shell PageMotion key 에 달이 없음) 손가락 끌기가 남긴 인라인 자리·투명도를 새 달에서 지운다 */
function clearDrag() {
  for (const el of monthTargets(document.querySelector(".page-enter"))) {
    el.style.removeProperty("transform");
    el.style.removeProperty("opacity");
    el.style.removeProperty("transition");
  }
}
/** 새 달 그리기 — Morph 가 칸 바뀜으로 움직이지 않게 표시하고, 끌기 흔적을 지운다 */
function swap(update: () => void) {
  monthSwap.now = true;
  try {
    flushSync(update);
  } finally {
    monthSwap.now = false;
  }
  clearDrag();
}

/**
 * 달 교체: 지금 내용이 넘기는 쪽으로 빠지며 옅어짐 → 교체 → 새 내용이 반대쪽에서 밀려 들어옴 (transform·opacity 만).
 * dir 1 = 다음 달(왼쪽으로 빠지고 오른쪽에서 들어옴), -1 = 지난달, 0 = 제자리에서 옅어졌다 나타남. 마지막 요청만 반영한다.
 * 손가락으로 끌던 중이면 그 자리(인라인 transform)에서 이어서 빠진다.
 */
export function createMonthMotion() {
  let animations: Animation[] = [];
  let generation = 0;
  const cancel = () => {
    generation++;
    animations.forEach((a) => a.cancel());
    animations = [];
  };
  const run = async (update: () => void, dir: -1 | 0 | 1) => {
    const box = document.querySelector(".page-enter");
    const olds = monthTargets(box);
    // 끌던 자리·빠지던 자리에서 이어 가려고 취소 전에 읽는다
    const from = olds.map((el) => {
      const cs = getComputedStyle(el);
      return { transform: cs.transform === "none" ? "translateX(0)" : cs.transform, opacity: cs.opacity };
    });
    cancel();
    const request = generation;
    if (!box || !olds.length || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      swap(update);
      return;
    }
    const css = getComputedStyle(document.documentElement);
    const duration = cssTimeMs(css.getPropertyValue("--dur-base"), 260);
    const easing = css.getPropertyValue("--ease-decelerate").trim() || "ease-out";
    // 빠지는 쪽은 ease-in 대신 토큰 ease-value (새 곡선을 만들지 않는다)
    const leave = css.getPropertyValue("--ease-standard").trim() || "ease-in-out";
    // 좌우 바뀜 거리는 토큰 하나(slide-x) — README "화면 안 좌우 바뀜"
    const shift = (parseFloat(css.getPropertyValue("--motion-slide-x")) || 28) * dir;
    // 손가락으로 끌던 자리(x)에서 넘기는 쪽으로 slide-x 만큼 더 가며 빠진다 — 거리가 짧아도 끌던 자리에서 가운데로 되돌아오지 않게
    animations = olds.map((el, i) => {
      const x = new DOMMatrixReadOnly(from[i].transform).m41;
      return el.animate([from[i], { transform: `translateX(${x - shift}px)`, opacity: 0 }], { duration: duration / 2, easing: leave, fill: "forwards" });
    });
    await Promise.all(animations.map((a) => a.finished.catch(() => {})));
    if (request !== generation) return;
    // 그사이 화면이 바뀌었으면(알림을 눌러 다른 화면으로 가며 달도 바꿀 때) 움직임 없이 달만 바꾼다 — 고른 달은 이미 저장돼 있다
    if (!box.isConnected) {
      cancel();
      swap(update);
      return;
    }
    swap(update);
    animations.forEach((a) => a.cancel());
    animations = monthTargets(document.querySelector(".page-enter")).map((el) =>
      el.animate([{ transform: `translateX(${shift}px)`, opacity: 0 }, { transform: "translateX(0)", opacity: 1 }], { duration, easing }),
    );
  };
  return {
    run,
    /** 넘기기를 버리면 끌던 자리도 지운다. 남기면 격자가 어긋난 채 멈춘다 */
    cancel: () => {
      cancel();
      clearDrag();
    },
  };
}
