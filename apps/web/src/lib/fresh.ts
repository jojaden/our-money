/** 방금(6초 안에) 기록한 지출인가 — 목록에서 들어오는 모션을 준다 */
export function isFresh(s: { created_at: string }): boolean {
  return Date.now() - new Date(s.created_at).getTime() < 6000;
}

const arrived = new Map<string, number>();
/** 도착과 첫 그리기 사이만 잇는다 — 길게 두면 그 사이 날짜·월을 바꿔 새로 그린 줄까지 움직인다 */
const ARRIVAL_MS = 500;

/** 앱을 보고 있는 동안 실시간으로 새로 들어온 줄. 만든 시각(created_at)은 그 폰 시계라 늦은 도착·어긋난 시계를 놓친다 */
export function markArrival(id: string, now = Date.now()): void {
  arrived.set(id, now);
}

export function justArrived(id: string, now = Date.now()): boolean {
  const at = arrived.get(id);
  return at !== undefined && now - at < ARRIVAL_MS;
}
