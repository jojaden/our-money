import type { LucideIcon } from "lucide-react";

export type IconSize = 16 | 20 | 24;

/** 장식 아이콘 — 이름은 곁의 글이나 버튼의 aria-label 이 맡는다. 굵기는 2 로 고정 */
export function Icon({ icon: Glyph, size = 20 }: { icon: LucideIcon; size?: IconSize }) {
  return <Glyph size={size} strokeWidth={2} aria-hidden="true" />;
}
