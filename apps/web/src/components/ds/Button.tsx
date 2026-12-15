"use client";

import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Icon } from "./Icon";
import { buttonClasses, isThenable, type ButtonSize, type ButtonVariant } from "./logic";

type NativeButton = Omit<React.ComponentPropsWithRef<"button">, "onClick">;

/**
 * 버튼 (docs/design-system/components/Button).
 * 처리 중(loading, 또는 onClick 이 돌려준 Promise 가 끝나기 전)에는 native disabled 가 아니라 aria-disabled 로 막는다 —
 * disabled 면 누르던 버튼이 포커스를 잃어 키보드·화면 읽기 사용자가 제자리를 잃는다. 글은 투명하게만 두어 폭과 이름이 그대로다.
 */
export function Button({
  variant = "filled",
  size = "md",
  block = false,
  loading = false,
  icon,
  className,
  type = "button",
  onClick,
  onActionError,
  children,
  ...rest
}: NativeButton & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  loading?: boolean;
  icon?: LucideIcon;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => unknown;
  onActionError?: (error: unknown) => void;
}) {
  const [pending, setPending] = useState(false);
  // state 는 다음 그림 뒤에야 바뀌어서, 같은 프레임의 두 번째 클릭은 ref 로 막는다
  const locked = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const busy = loading || pending;

  const click = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (busy || locked.current) {
      e.preventDefault();
      return;
    }
    let result: unknown;
    try {
      result = onClick?.(e);
    } catch (error) {
      if (onActionError) onActionError(error);
      else throw error;
      return;
    }
    if (!isThenable(result)) return;
    locked.current = true;
    setPending(true);
    const settle = () => {
      locked.current = false;
      if (mounted.current) setPending(false);
    };
    result.then(settle, (err) => {
      settle();
      if (onActionError) onActionError(err);
      else throw err;
    });
  };

  return (
    <button {...rest} type={type} className={buttonClasses({ variant, size, block, className })} aria-disabled={busy || undefined} aria-busy={busy || undefined} onClick={click}>
      {busy ? (
        <>
          <span className="bt-face">
            {icon && <Icon icon={icon} />}
            {children}
          </span>
          <span className="bt-spin" aria-hidden="true" />
        </>
      ) : (
        <>
          {icon && <Icon icon={icon} />}
          {children}
        </>
      )}
    </button>
  );
}

/** 아이콘만 있는 버튼 — label 이 곧 접근 가능한 이름이라 빼먹을 수 없다 */
export function IconButton({ icon, label, className = "", type = "button", ...rest }: NativeButton & { icon: LucideIcon; label: string; onClick?: React.MouseEventHandler<HTMLButtonElement> }) {
  return (
    <button {...rest} type={type} className={`iconbtn ${className}`.trim()} aria-label={label}>
      <Icon icon={icon} />
    </button>
  );
}
