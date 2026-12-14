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

/** 장부에서 쓰는 금액 범위 (DB migrations/005, 011, 028). */
export const MAX_AMOUNT = 1_000_000_000;
export const MAX_SPENDING = 100_000_000;
export const MAX_GOAL = 10_000_000_000;

export function parseAmount(text: string): number | null | undefined {
  const cleaned = text.trim().replace(/[\s,]/g, "").replace(/원$/, "").replace(/^−/, "-");
  if (!cleaned) return null;
  if (!/^[+-]?\d+$/.test(cleaned)) return undefined;
  const number = Number(cleaned);
  if (Number.isSafeInteger(number)) return number;
  return Math.sign(number) * Number.MAX_SAFE_INTEGER;
}

export function amountError(value: number | null, max: number, min = 0): string | null {
  if (value === null) return null;
  if (value < min) return `${min.toLocaleString("ko-KR")}원 이상 적어 주세요.`;
  if (value > max) return `${max.toLocaleString("ko-KR")}원까지 적을 수 있어요.`;
  return null;
}

const RADIO_STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

export function radioIndex(key: string, current: number, length: number): number | null {
  if (current < 0 || length < 1) return null;
  if (key === "Home") return 0;
  if (key === "End") return length - 1;
  const step = RADIO_STEP[key];
  return typeof step === "number" ? (current + step + length) % length : null;
}

/** 방향키는 보이는 격자 안에서만 움직이고 Home·End는 같은 주의 양 끝으로 간다. */
export function calendarGridIndex(key: string, current: number, length: number): number | null {
  if (current < 0 || current >= length) return null;
  const columns = 7;
  const first = current - (current % columns);
  const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
  let next = current;
  if (key === "Home") next = first;
  else if (key === "End") next = Math.min(first + columns - 1, length - 1);
  else if (typeof steps[key] === "number") next += steps[key];
  else return null;
  return next < 0 || next >= length ? current : next;
}
