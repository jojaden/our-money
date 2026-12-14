// 화면 부품의 순수 로직. React 없이 node:test 로 돌린다 (src/components/ds.test.mjs).

export type ButtonVariant = "filled" | "tinted" | "gray" | "plain" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

// 옛 .btn 클래스를 그대로 낸다 — 화면은 한 픽셀도 달라지지 않아야 한다
const VARIANT_CLASS: Record<ButtonVariant, string> = { filled: "", tinted: "secondary", gray: "tonal", plain: "ghost", danger: "danger" };

export function buttonClasses({ variant = "filled", size = "md", block = false, className = "" }: { variant?: ButtonVariant; size?: ButtonSize; block?: boolean; className?: string }): string {
  return ["btn", VARIANT_CLASS[variant], size === "md" ? "" : size, block ? "block" : "", className].filter(Boolean).join(" ");
}

export function isThenable(v: unknown): v is PromiseLike<unknown> {
  return typeof v === "object" && v !== null && typeof (v as { then?: unknown }).then === "function";
}

/** 기관 로고가 없을 때 타일에 쓰는 첫 글자 — 앞의 영문을 떼고("KB국민은행" → 국) 영문뿐이면 그 첫 글자("SC" → S) */
export function institutionInitial(name: string): string {
  const n = name.trim();
  return [...(n.replace(/^[A-Za-z]+/, "") || n)][0] ?? "";
}

/** 쉼표로 묶은 숫자("1,234,567")를 묶음으로 나눈다 — 좁은 칸에서 쉼표 뒤로만 줄을 바꾸게 */
export function amountGroups(formatted: string): string[] {
  return formatted.split(",");
}
