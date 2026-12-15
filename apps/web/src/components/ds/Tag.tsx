import type { ReactNode } from "react";

/**
 * 상태 알약(.pill): 누르지 않는 짧은 상태 글(확인 필요·D-3·목표 달성). 고르는 칩(Chip)과 달리 버튼이 아니다.
 * 색은 tone 으로만 고르고 뜻은 늘 글로 함께 쓴다(색만으로 갈리지 않게).
 */
export function Tag({ tone = "neutral", children }: { tone?: "neutral" | "positive" | "negative" | "warning"; children: ReactNode }) {
  return <span className={tone === "neutral" ? "pill" : `pill ${tone}`}>{children}</span>;
}
