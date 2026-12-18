/**
 * 홈 금액 넘기기(HomeScene)의 위치 계산. 위치 x 는 실수 칸 번호이고, 칸 n 개가 고리처럼 돈다.
 * 화면은 이 값으로 transform·opacity 만 바꾼다 — React 상태는 정착했을 때만 바꾼다.
 */

/** 놓은 뒤 정착 시간(ms) — 이 안에서 감속하고 아주 작게 한 번 넘었다 돌아온다 */
export const SETTLE_MS = 460;
/** 방향을 정하기 전 움직임(px). 이 안에서는 탭으로 본다 */
export const SLOP_PX = 6;
/** 시작 폭의 이 비율 넘게 끌면 한 칸 */
export const DISTANCE_RATIO = 0.23;
/** 이 속도(px/ms) 넘게 튕기면 짧게 끌어도 한 칸 */
export const FLING_SPEED = 0.45;
/** 마지막 움직임이 이보다 오래(ms) 멈춰 있었으면 튕김 속도는 0 */
const STALE_MS = 90;

/** 칸 i 에서 본 x 의 가장 가까운 거리 (-n/2 ~ n/2) */
export function wrap(x: number, n: number): number {
  return x - n * Math.round(x / n);
}

export function mod(i: number, n: number): number {
  return ((i % n) + n) % n;
}

/** 위치 x 에서 칸 j 의 모습. 한 칸 떨어지면 폭의 78% 옆, 8.5% 작게, 안 보인다. 이름표는 금액보다 16px 덜 간다 */
export function faceAt(j: number, x: number, n: number) {
  const d = wrap(j - x, n);
  const a = Math.min(1, Math.abs(d));
  return { shift: d * 78, scale: 1 - 0.085 * a, opacity: 1 - a * a * (2 - a), caption: -d * 16 };
}

/** 위치 x 에서 점 j: 선택에 가까울수록 6px → 약 17px 로 늘고 진해진다 */
export function dotAt(j: number, x: number, n: number) {
  const t = Math.max(0, 1 - Math.abs(wrap(j - x, n)));
  return { stretch: 1 + t * 1.8, opacity: 0.22 + 0.64 * t };
}

/**
 * 손을 뗀 순간 몇 칸 갈지 (-1·0·1). dx: 시작점에서 왼쪽으로 끈 거리(px, 다음 칸이 +), v: 같은 방향 속도(px/ms).
 * 취소(pointercancel)는 늘 제자리.
 */
export function releaseStep(dx: number, width: number, v: number, cancelled = false): -1 | 0 | 1 {
  if (cancelled) return 0;
  if (Math.abs(dx) > DISTANCE_RATIO * width || Math.abs(v) > FLING_SPEED) return Math.sign(dx || v) as -1 | 1;
  return 0;
}

/** 마지막 움직임 뒤 손을 떼기까지 쉰 시간(ms)이 길면 튕김이 아니다 */
export function releaseSpeed(speed: number, idleMs: number): number {
  return idleMs > STALE_MS ? 0 : speed;
}

/**
 * 정착 곡선 — 놓을 때의 위치·속도에서 목표로 감쇠 진동(임계 감쇠보다 조금 덜). t 초 뒤 위치.
 * delta: 시작 위치 - 목표, velocity: 칸/초.
 */
export function settleAt(t: number, dest: number, delta: number, velocity: number): number {
  if (t * 1000 >= SETTLE_MS) return dest;
  return dest + Math.exp(-15 * t) * (delta * Math.cos(10 * t) + ((velocity + 15 * delta) / 10) * Math.sin(10 * t));
}
