/** 보내지 못한 저장을 기기에 보관하는 곳. 주인(email)은 저장마다 남긴다 — 로그인이 풀린 동안에도 누구 것인지 잃지 않게 */
export const OUTBOX_KEY = "our-money-outbox";

type Owned = { email?: string | null };

let closed = false;

export function saveOutbox(items: Owned[]) {
  // 로그아웃을 시작한 뒤에 끝난 저장이 지운 보관함을 되살리지 않게
  if (closed) return;
  try {
    if (items.length === 0) localStorage.removeItem(OUTBOX_KEY);
    else localStorage.setItem(OUTBOX_KEY, JSON.stringify({ email: items[0].email ?? null, items }));
  } catch {}
}

/** 이 계정이 남긴 저장만 꺼낸다. 다른 계정 것뿐이면 지운다 */
export function readOutbox<T extends Owned>(email: string): T[] {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    if (!raw) return [];
    const saved = JSON.parse(raw) as { email?: string | null; items?: T[] };
    const mine = Array.isArray(saved.items) ? saved.items.filter((p) => (p.email ?? saved.email) === email) : [];
    if (mine.length === 0) localStorage.removeItem(OUTBOX_KEY);
    return mine;
  } catch {
    return [];
  }
}

/** 로그아웃: 지우고, 화면을 다시 열 때까지 더 쓰지 않는다 */
export function closeOutbox() {
  closed = true;
  try {
    localStorage.removeItem(OUTBOX_KEY);
  } catch {}
}
