import type { Owner } from "@/lib/types";

export type PersonMarkSize = 16 | 24 | 40;

// 24칸 도화지에 머리 원 하나와 어깨 — 원 안에 다 들어가서 따로 자르지 않는다
const HEAD = { cx: 12, cy: 9.2, r: 3.6 };
const SHOULDERS = "M4.8 20.4c.9-3.7 3.8-5.6 7.2-5.6s6.3 1.9 7.2 5.6z";

// 바탕은 -soft, 사람 모양은 -ink: 밝은 --person-a 를 모양에 쓰면 라이트에서 바탕과 2:1 이라 그래픽 기준(3:1)에 못 미친다
const SOFT = { a: "var(--person-a-soft)", b: "var(--person-b-soft)" } as const;
const INK = { a: "var(--person-a-ink)", b: "var(--person-b-ink)" } as const;

function Person({ who, x, y, d }: { who: "a" | "b"; x: number; y: number; d: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${d / 24})`}>
      <circle cx={12} cy={12} r={12} fill={SOFT[who]} />
      <circle cx={HEAD.cx} cy={HEAD.cy} r={HEAD.r} fill={INK[who]} />
      <path d={SHOULDERS} fill={INK[who]} />
    </g>
  );
}

/**
 * 사람 표시 — 개인은 원 안의 사람 모양, 공동은 같은 크기 칸 안에서 대각선으로 겹친 두 원(왼쪽 위 a, 오른쪽 아래 b).
 * 이니셜은 쓰지 않는다(두 이름이 같은 글자로 시작할 수 있다). a·b 는 색으로 갈리므로 곁에 이름이 보이면 label 을 생략(장식),
 * 이름이 안 보이면 label 로 접근 가능한 이름을 준다. 공동의 겹침 테두리는 --mark-ring 으로, 바탕이 다른 곳은 쓰는 쪽 CSS 가 덮는다.
 */
export function PersonMark({ owner, size, label, className }: { owner: Owner; size: PersonMarkSize; label?: string; className?: string }) {
  const named = label ? ({ role: "img", "aria-label": label } as const) : ({ "aria-hidden": true } as const);
  return (
    <svg className={className ? `pm ${className}` : "pm"} viewBox={`0 0 ${size} ${size}`} style={{ width: size, height: size }} {...named}>
      {label && <title>{label}</title>}
      {owner === "joint" ? <Joint size={size} /> : <Person who={owner} x={0} y={0} d={size} />}
    </svg>
  );
}

function Joint({ size }: { size: number }) {
  const d = size * 0.62;
  const ring = 1.5;
  return (
    <>
      <Person who="a" x={0} y={0} d={d} />
      <circle cx={size - d / 2} cy={size - d / 2} r={d / 2 + ring} fill="var(--mark-ring, var(--bg-elevated))" />
      <Person who="b" x={size - d} y={size - d} d={d} />
    </>
  );
}
