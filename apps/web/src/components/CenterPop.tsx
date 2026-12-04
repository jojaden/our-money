"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Morph, still, tokens } from "./Morph";
import { useBackToClose, useLayer } from "./ui";

/**
 * 화면 가운데에 뜨는 작은 창 (달 고르기). 공용 Sheet(바텀 시트)와 따로 둔 뼈대라 다른 시트에는 영향이 없다.
 * 뒤로 가기·Esc·바깥 누르기·× 로 닫고, 열린 동안 뒤 화면은 inert(초점 가둠), 닫히면 연 버튼으로 초점을 돌려준다.
 * 투명도와 scale(0.96→1)만 움직이고, 움직임 줄이기에서는 투명도만 움직인다.
 */
export function CenterPop({
  open,
  onOpenChange,
  title,
  children,
  footer,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const [shown, setShown] = useState(open);
  const panel = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useBackToClose(open, onOpenChange);
  useLayer(open, veil);
  if (open && !shown) setShown(true);

  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    const k = tokens();
    const scale = still() ? "none" : "scale(0.96)";
    if (open) {
      el.focus({ preventScroll: true });
      el.animate([{ transform: scale, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: k.press, easing: k.out });
      veil.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: k.press, easing: k.out });
      return;
    }
    if (!shown) return;
    const a = el.animate([{ transform: "none", opacity: 1 }, { transform: scale, opacity: 0 }], { duration: k.press, easing: k.out, fill: "forwards" });
    const b = veil.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: k.press, easing: k.out, fill: "forwards" });
    a.onfinish = () => setShown(false);
    return () => {
      a.cancel();
      b?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 열고 닫을 때만
  }, [open]);

  if (!shown) return null;
  return createPortal(
    <div ref={veil} className="center-pop" inert={!open} onClick={() => onOpenChange(false)}>
      <div
        ref={panel}
        className="center-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") onOpenChange(false);
        }}
      >
        <div className="center-head">
          <h2 id={titleId} key={title}>
            {title}
          </h2>
          <button type="button" className="cal-close" aria-label="닫기" onClick={() => onOpenChange(false)}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="center-body">
          <Morph>{children}</Morph>
        </div>
        {footer && <div className="center-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
