import type { ReactNode, Ref } from "react";
import { ChevronDown } from "lucide-react";
import { Icon } from "./Icon";

/**
 * 접는 줄(.fold-row): 아래 내용을 펼치고 접는 버튼. 상태는 aria-expanded 와 "펼치기/접기" 글로 함께 알린다.
 * clip: 펼치면 다 보이는 미리 보기 글이라 한 줄로 자른다. 상태 글(끝낸 4건 등)은 자르지 않고 줄을 바꾼다.
 */
export function Disclosure({
  open,
  onToggle,
  children,
  icon,
  more = "펼치기",
  ruled = false,
  clip = false,
  className = "",
  ref,
}: {
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  icon?: ReactNode;
  more?: "펼치기" | "보기";
  ruled?: boolean;
  clip?: boolean;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button ref={ref} type="button" className={`fold-row${ruled ? " ruled" : ""}${className ? ` ${className}` : ""}`} aria-expanded={open} onClick={onToggle}>
      <span className={clip ? "fold-t clip" : "fold-t"}>
        {icon}
        {children}
      </span>
      <span className="fold-a">
        {open ? "접기" : more}
        <Icon icon={ChevronDown} />
      </span>
    </button>
  );
}
