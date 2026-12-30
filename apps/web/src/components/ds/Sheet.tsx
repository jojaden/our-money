"use client";

import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, X } from "lucide-react";
import { Icon } from "./Icon";
import { IconButton } from "./Button";
import { Drawer } from "vaul";
import { Morph, still, tokens } from "../Morph";
import { afterSheet, useBackToClose } from "./Layer";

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
  typing,
  host,
  onBlocked,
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
  /** 바닥 시트인데 금액·날짜를 적는 칸이 있으면 true — 키보드가 뜨면 시트가 그 위로 올라온다. 끌어내려 닫는 짧은 창에만 쓴다 */
  typing?: boolean;
  /**
   * 주면 시트 대신 이 자리에 판으로 연다(넓은 화면의 목록-상세). 열린 채 주었다 뺐다 해도 내용의 상태와 뒤로 가기 기록은 그대로.
   * 판은 화면을 막지 않아, 바깥을 누르면 판을 닫은 뒤 그 일을 한다. 적던 내용이 있으면 하지 않고 판으로 초점을 옮긴다.
   */
  host?: HTMLElement | null;
  /** 판에 적던 내용이 있어 바깥에서 누른 일을 하지 않았을 때 — 왜 안 되는지 말로 알린다(튀기는 이유를 말하지 않고 모션을 줄이면 없다) */
  onBlocked?: () => void;
}) {
  const pane = open ? (host ?? null) : null;
  const titleId = useId();
  useBackToClose(open, onOpenChange, () => onOpenChange(false));
  const content = useRef<HTMLDivElement>(null);
  usePageViewport(open && (!!page || !!typing) && !pane, content);
  // 연 곳 기억: Drawer.Trigger 없이 open 으로 열어 Radix 가 돌려줄 곳을 모른다 — 열리는 순간의 초점을 잡아 두고, 닫히면(Esc·뒤로 가기·닫기·바깥) 그리로 돌려준다
  const opener = useRef<HTMLElement | null>(null);
  const group = useRef<HTMLElement | null>(null);
  const scope = useRef<ParentNode | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    opener.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    group.current = opener.current?.closest("[data-focus-group]") ?? null;
    // 다른 시트 안에서 열었으면 그 시트 안에서만 다시 찾는다 — 뒤에 가려진 화면에도 같은 줄이 있다
    scope.current = opener.current?.closest('[role="dialog"]') ?? document;
  }, [open]);
  const restoreFocus = () => {
    // 창 폭이 바뀌면 목록이 다시 마운트돼 연 줄이 새 요소가 된다 — 줄 이름(data-row)으로 다시 찾는다.
    // 수정하거나 지운 행이 사라지면 같은 목록의 제목으로 돌아간다.
    const key = opener.current?.dataset.row;
    const within = scope.current;
    let el = opener.current?.isConnected
      ? opener.current
      : ((key ? within?.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"]`) : null) ?? group.current?.querySelector<HTMLElement>("[data-focus-title]"));
    // 줄과 묶음이 함께 사라졌으면(그 사람의 마지막 줄) 열려 있는 그 시트에 남긴다
    if (!el?.isConnected && key && within instanceof HTMLElement) el = within;
    opener.current = null;
    group.current = null;
    scope.current = null;
    if (!el?.isConnected || el.closest("[inert]")) return false;
    el.focus({ preventScroll: true });
    return true;
  };
  // 시트가 열린 채 판으로 바뀌면 Radix 가 내려간 시트의 초점을 늦게 되돌리려 한다 — 그때를 가린다
  const paned = useRef(false);
  useLayoutEffect(() => {
    if (pane) {
      paned.current = true;
      content.current?.focus({ preventScroll: true });
      return;
    }
    const was = paned.current;
    paned.current = false;
    // 바깥을 눌러 닫은 때는 초점이 누른 것에 있다
    if (was && !open && (!document.activeElement || document.activeElement === document.body)) restoreFocus();
  }, [pane, open]);
  const nudge = () => {
    if (still()) return;
    // 오르내리는 한 번 — 토큰(dur-swap · ease-value)으로
    const t = tokens();
    content.current?.animate([{ translate: "0 0" }, { translate: "0 -10px" }, { translate: "0 0" }], { duration: t.swap, easing: t.value });
  };
  useEffect(() => {
    if (!pane) return;
    const outside = (event: MouseEvent) => {
      const at = event.target as Element;
      // 새 탭으로 여는 누름은 이 화면의 기록을 건드리지 않는다. 토스트·다른 창은 본문·메뉴 밖에 있어 그대로 눌린다
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || content.current?.contains(at) || !at.closest(".canvas, .rail")) return;
      const hit = at.closest<HTMLElement>("a[href], button, input, select, textarea, label, summary, [role='button']");
      if (!hit) return;
      event.preventDefault();
      event.stopPropagation();
      if (keep) {
        if (!content.current?.contains(document.activeElement)) content.current?.focus({ preventScroll: true });
        onBlocked?.();
        return nudge();
      }
      // 판 기록이 빠진 뒤에 누른다 — 먼저 하면 옮긴 화면이 판 기록 위에 쌓인다
      hit.focus({ preventScroll: true });
      afterSheet(() => hit.click());
      onOpenChange(false);
    };
    document.addEventListener("click", outside, true);
    return () => document.removeEventListener("click", outside, true);
  });
  // 뒤로(‹): 안드로이드 뒤로 가기와 같은 길 — 맨 위 기록 한 칸(단계가 있으면 이전 단계, 없으면 이 화면)을 뺀다
  const back = () => (window.history.state?.sheet ? window.history.back() : onOpenChange(false));
  const heading = pane ? (
    <h2 id={titleId} key={title}>
      {title}
    </h2>
  ) : (
    <Drawer.Title asChild key={title}>
      <h2>{title}</h2>
    </Drawer.Title>
  );
  const inner = (
    <>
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
    </>
  );
  if (pane) {
    return createPortal(
      <div ref={content} className={`detail-pane ${className}`} role="region" aria-labelledby={titleId} tabIndex={-1} data-no-swipe="">
        {inner}
      </div>,
      pane,
    );
  }
  return (
    // repositionInputs 끔: vaul 은 키보드가 뜬 동안 잰 높이를 인라인 height 로 남겨, 키보드를 내려도 시트가 그만큼 낮게 갇혔다.
    // 키보드 높이는 한 곳에서만 뺀다 — 앱은 웹뷰가 키보드만큼 줄고(MainActivity), 브라우저 입력 화면은 usePageViewport 가 맞춘다
    <Drawer.Root open={open} onOpenChange={onOpenChange} dismissible={!keep && !page} direction={page ? "right" : "bottom"} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="sheet-overlay" onClick={keep ? nudge : page ? () => onOpenChange(false) : undefined} />
        <Drawer.Content
          ref={content}
          className={`sheet ${page ? "page " : typing ? "typing " : ""}${className}`}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            content.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            if (paned.current || restoreFocus()) event.preventDefault();
          }}
        >
          {inner}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
