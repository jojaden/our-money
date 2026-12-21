"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { ChevronLeft, X } from "lucide-react";
import { Icon } from "./Icon";
import { IconButton } from "./Button";
import { Drawer } from "vaul";
import { Morph, still, tokens } from "../Morph";
import { useBackToClose } from "./Layer";

/**
 * 입력 화면을 보이는 영역(visualViewport)에 맞춘다: 높이·위치를 CSS 변수(--vv-h · --vv-top)로 바로 써서(다시 그리기 없음)
 * 맨 아래 버튼이 키보드 바로 위에 온다. 앱 웹뷰는 이미 키보드만큼 줄어 있어 보이는 높이 = 창 높이라 두 번 빼지 않는다.
 * 같은 폭에서 본 가장 큰 높이보다 120px 넘게 줄면 키보드가 뜬 것(data-kb)으로 본다.
 */
function usePageViewport(on: boolean, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!on || !vv) return;
    let base = 0;
    let width = 0;
    let raf = 0;
    const fit = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        base = 0;
      }
      base = Math.max(base, vv.height);
      const kb = base - vv.height > 120;
      el.style.setProperty("--vv-h", `${vv.height}px`);
      el.style.setProperty("--vv-top", `${vv.offsetTop}px`);
      el.toggleAttribute("data-kb", kb);
      // 키보드가 올라오면 적던 칸이 가려지지 않게 본문 안에서만 당겨 온다
      const at = document.activeElement;
      if (kb && (at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement) && el.contains(at)) at.scrollIntoView({ block: "nearest" });
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(fit);
    };
    fit();
    vv.addEventListener("resize", schedule);
    vv.addEventListener("scroll", schedule);
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener("resize", schedule);
      vv.removeEventListener("scroll", schedule);
    };
  }, [on, ref]);
}

export function Sheet({
  open,
  onOpenChange,
  title,
  children,
  footer,
  headerAction,
  className = "",
  keep,
  page,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  headerAction?: React.ReactNode;
  className?: string;
  /**
   * 적던 내용이 있으면 true — 바깥 누르기·끌어내리기로는 닫히지 않는다(실수로 잃지 않게).
   * 일부러 닫는 길은 남긴다: 뒤로 가기·Esc·머리의 닫기(×). 바깥을 누르면 시트가 살짝 튀어 안 닫힌다는 것을 보여 준다.
   */
  keep?: boolean;
  /**
   * 키보드를 띄우는 입력이면 true — 폰에서는 바닥 시트 대신 오른쪽에서 들어오는 꽉 찬 화면(토스 입력 화면):
   * 위 막대의 뒤로(‹), 큰 질문 제목, 맨 아래 붙은 버튼. 키보드가 뜨면 버튼이 키보드 바로 위에 꽉 차게 붙는다.
   * 데스크톱(1024px~)은 가운데 카드로 둔다.
   */
  page?: boolean;
}) {
  useBackToClose(open, onOpenChange, () => onOpenChange(false));
  const content = useRef<HTMLDivElement>(null);
  usePageViewport(open && !!page, content);
  // 연 곳 기억: Drawer.Trigger 없이 open 으로 열어 Radix 가 돌려줄 곳을 모른다 — 열리는 순간의 초점을 잡아 두고, 닫히면(Esc·뒤로 가기·닫기·바깥) 그리로 돌려준다
  const opener = useRef<HTMLElement | null>(null);
  const group = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    opener.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    group.current = opener.current?.closest("[data-focus-group]") ?? null;
  }, [open]);
  const nudge = () => {
    if (still()) return;
    // 오르내리는 한 번 — 토큰(dur-swap · ease-value)으로
    const t = tokens();
    content.current?.animate([{ translate: "0 0" }, { translate: "0 -10px" }, { translate: "0 0" }], { duration: t.swap, easing: t.value });
  };
  // 뒤로(‹): 안드로이드 뒤로 가기와 같은 길 — 맨 위 기록 한 칸(단계가 있으면 이전 단계, 없으면 이 화면)을 뺀다
  const back = () => (window.history.state?.sheet ? window.history.back() : onOpenChange(false));
  const heading = (
    <Drawer.Title asChild key={title}>
      <h2>{title}</h2>
    </Drawer.Title>
  );
  return (
    // repositionInputs 끔: vaul 은 키보드가 뜬 동안 잰 높이를 인라인 height 로 남겨, 키보드를 내려도 시트가 그만큼 낮게 갇혔다.
    // 키보드 높이는 한 곳에서만 뺀다 — 앱은 웹뷰가 키보드만큼 줄고(MainActivity), 브라우저 입력 화면은 usePageViewport 가 맞춘다
    <Drawer.Root open={open} onOpenChange={onOpenChange} dismissible={!keep && !page} direction={page ? "right" : "bottom"} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="sheet-overlay" onClick={keep ? nudge : page ? () => onOpenChange(false) : undefined} />
        <Drawer.Content
          ref={content}
          className={`sheet ${page ? "page " : ""}${className}`}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            content.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            // 수정하거나 지운 행이 사라지면 같은 목록의 제목으로 돌아간다.
            const el = opener.current?.isConnected ? opener.current : group.current?.querySelector<HTMLElement>("[data-focus-title]");
            opener.current = null;
            group.current = null;
            if (!el?.isConnected || el.closest("[inert]")) return;
            event.preventDefault();
            el.focus({ preventScroll: true });
          }}
        >
          {page ? (
            <>
              <div className="page-bar">
                <button type="button" className="page-back" aria-label={keep ? "뒤로 (적던 내용은 지워질 수 있어요)" : "뒤로"} onClick={back}>
                  <Icon icon={ChevronLeft} />
                </button>
                {/* 오른쪽: 삭제 같은 머리 버튼, 그리고 단계가 몇이든 한 번에 닫는 × */}
                <div className="page-actions">
                  {headerAction}
                  <IconButton variant="close" className="sheet-close" icon={X} label={keep ? "닫기 (적던 내용은 지워져요)" : "닫기"} onClick={() => onOpenChange(false)} />
                </div>
              </div>
              {/* 단계가 바뀌면 질문 제목이 겹쳐 바뀐다 */}
              <Morph className="sheet-head" track=":scope > *">
                {heading}
              </Morph>
            </>
          ) : (
            <>
              <div className="sheet-handle" aria-hidden="true" />
              {/* 제목이 바뀌면(예: 새 할 일 → 새 일정) 겹쳐 바뀌고, 칸이 생기고 빠지면 시트가 스르륵 늘고 준다 */}
              <Morph className="sheet-head" track=":scope > *">
                {heading}
                {headerAction}
                {/* 입력 시트(keep 을 넘김)는 닫기를 늘 둔다 — 적던 내용이 생길 때만 나타나면 "공동"처럼 기본값을 고른 동안엔 안 보여 들쭉날쭉했다 */}
                {keep !== undefined && (
                  <IconButton variant="close" className="sheet-close" icon={X} label={keep ? "닫기 (적던 내용은 지워져요)" : "닫기"} onClick={() => onOpenChange(false)} />
                )}
              </Morph>
            </>
          )}
          <div className="sheet-body">
            <Morph>{children}</Morph>
          </div>
          {footer && <div className="sheet-foot">{footer}</div>}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
