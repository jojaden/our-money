import type { HTMLAttributes, ReactNode, Ref } from "react";
import Link from "next/link";

type RowBase = {
  /** 앞 표시(PersonMark·분류 아이콘·카드 그림). 없으면 no-lead 줄이 되어 구분선도 왼쪽 끝부터 긋는다 */
  lead?: ReactNode;
  /** 가운데 칸 — 제목(.t)과 보조 줄(.s)을 감싼 요소 하나 */
  children: ReactNode;
  /** 끝 칸 — 금액(.r)·화살표·버튼 같은 요소 하나 */
  trail?: ReactNode;
  className?: string;
  /** 분류 줄: 금액 칸 112px 을 지켜 막대 길이를 맞춘다. 앞 표시(분류 아이콘)가 있으면 icon, 없어도 no-lead 를 붙이지 않는다 */
  variant?: "catrow";
};
type RowProps = RowBase &
  (
    | ({ href: string; onClick?: HTMLAttributes<HTMLAnchorElement>["onClick"]; ref?: Ref<HTMLAnchorElement> } & Omit<HTMLAttributes<HTMLAnchorElement>, "onClick" | "children" | "className">)
    | ({ href?: undefined; onClick: HTMLAttributes<HTMLButtonElement>["onClick"]; ref?: Ref<HTMLButtonElement> } & Omit<HTMLAttributes<HTMLButtonElement>, "onClick" | "children" | "className">)
    | ({ href?: undefined; onClick?: undefined; ref?: Ref<HTMLDivElement> } & Omit<HTMLAttributes<HTMLDivElement>, "onClick" | "children" | "className">)
  );

/**
 * 목록 줄(.row): 앞 표시 · 가운데 · 끝 세 칸을 이 순서로 놓는다. 목록(.rows) 안에 두어야 큰 글자에서 접힌다(controls.css @container rows).
 * href 가 있으면 링크, onClick 이 있으면 버튼, 둘 다 없으면 읽기만 하는 줄이다.
 */
export function ListRow({ lead, children, trail, className, variant, ...rest }: RowProps) {
  const hasLead = lead !== undefined && lead !== null && lead !== false;
  const shape = variant === "catrow" ? (hasLead ? " catrow icon" : " catrow") : hasLead ? "" : " no-lead";
  const cls = `row${shape}${className ? ` ${className}` : ""}`;
  const kids = (
    <>
      {lead}
      {children}
      {trail}
    </>
  );
  if (rest.href !== undefined) {
    const { href, ...a } = rest;
    return (
      <Link href={href} className={cls} {...a}>
        {kids}
      </Link>
    );
  }
  if (rest.onClick !== undefined) {
    return (
      <button type="button" className={cls} {...(rest as HTMLAttributes<HTMLButtonElement>)}>
        {kids}
      </button>
    );
  }
  return (
    <div className={cls} {...(rest as HTMLAttributes<HTMLDivElement>)}>
      {kids}
    </div>
  );
}
