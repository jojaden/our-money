import type { LucideIcon } from "lucide-react";

export type IconSize = 14 | 16 | 20 | 22 | 24;

/**
 * 장식 아이콘 — 이름은 곁의 글이나 버튼의 aria-label 이 맡는다. 굵기는 2 로 고정.
 * 자리마다 CSS(`.row svg` 등)가 크기를 정하면 그 값이 이기고, size 는 CSS 가 없는 자리의 크기다.
 */
export function Icon({ icon: Glyph, size = 20, className }: { icon: LucideIcon; size?: IconSize; className?: string }) {
  return <Glyph size={size} strokeWidth={2} className={className} aria-hidden="true" />;
}
