import type { ComponentPropsWithRef, ElementType, ReactNode } from "react";

type CardProps<T extends ElementType> = { as?: T; className?: string } & Omit<ComponentPropsWithRef<T>, "as" | "className">;

/**
 * 카드 바탕(.card): 묶음의 흰 판. 묶음 이름(group-head)은 카드 밖 위에 두고, 카드 안 제목이 필요할 때만 CardHeader 를 쓴다.
 * as: 누르는 카드는 button·Link, 높이가 바뀌는 카드는 Morph 로 낸다.
 */
export function Card<T extends ElementType = "div">({ as, className, ...rest }: CardProps<T>) {
  const Tag: ElementType = as ?? "div";
  return <Tag className={className ? `card ${className}` : "card"} {...rest} />;
}

/**
 * 카드 안 머리 줄(.card-head): 제목과 덧말(aside). 덧말은 한 줄에 안 들어가면 다음 줄로 내려간다.
 * level: 화면 제목(h1) 아래 묶음이면 2, 묶음 안 카드면 3.
 */
export function CardHeader({ title, aside, id, level = 3 }: { title: ReactNode; aside?: ReactNode; id?: string; level?: 2 | 3 }) {
  const H = level === 2 ? "h2" : "h3";
  return (
    <div className="card-head">
      <H id={id}>{title}</H>
      {aside}
    </div>
  );
}
