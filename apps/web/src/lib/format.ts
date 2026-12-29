const nf = new Intl.NumberFormat("ko-KR");

export function num(n: number): string {
  return nf.format(Math.round(n));
}

/** 부호를 붙인 금액: +12,000 / −3,000 */
export function signed(n: number): string {
  if (n === 0) return "0";
  return (n > 0 ? "+" : "−") + nf.format(Math.abs(Math.round(n)));
}

/** 그래프 눈금 전용 어림 금액: 1,250만 / 3.2억 — 반올림하므로 기록·몫 같은 금액에는 쓰지 않는다(numKo) */
export function short(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 100_000_000) return `${(n / 100_000_000).toFixed(1).replace(/\.0$/, "")}억`;
  if (abs >= 10_000) return `${nf.format(Math.round(n / 10_000))}만`;
  return nf.format(n);
}

/** 좁은 자리의 금액을 한국식 단위로 정확히: 132,000 → 13만 2천, 1,234,500 → 123만 4,500, 120,000,000 → 1억 2,000만 */
export function numKo(n: number): string {
  if (!Number.isFinite(n)) return nf.format(n);
  const v = Math.round(n);
  const sign = v < 0 ? "−" : "";
  const abs = Math.abs(v);
  const eok = Math.floor(abs / 100_000_000);
  const man = Math.floor((abs % 100_000_000) / 10_000);
  const rest = abs % 10_000;
  const parts: string[] = [];
  if (eok) parts.push(`${nf.format(eok)}억`);
  if (man) parts.push(`${nf.format(man)}만`);
  // "1억 5천"은 1억 5천만으로 읽히므로 천 단위 줄임은 만 자리 바로 뒤에서만
  if (rest) parts.push(man && rest % 1_000 === 0 ? `${rest / 1_000}천` : nf.format(rest));
  return sign + (parts.join(" ") || "0");
}

export function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** n 년 전 같은 날. 2월 29일처럼 그해에 없는 날이면 다음 날 (없는 날짜는 DB 가 거절한다) */
export function yearsBefore(s: string, n: number): string {
  const d = parseYmd(s);
  return ymd(new Date(d.getFullYear() - n, d.getMonth(), d.getDate()));
}

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

export function dayLabel(s: string, today = ymd(new Date())): string {
  const d = parseYmd(s);
  const t = parseYmd(today);
  const diff = Math.round((t.getTime() - d.getTime()) / 86_400_000);
  const base = `${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEK[d.getDay()]}요일`;
  if (diff === 0) return `오늘 · ${base}`;
  if (diff === 1) return `어제 · ${base}`;
  return base;
}

/** 월급날 같은 날짜까지 남은 날: "오늘", "내일", "D-3", "3일 지남" */
export function dDay(s: string, today: string): string {
  const diff = Math.round((parseYmd(s).getTime() - parseYmd(today).getTime()) / 86_400_000);
  if (diff === 0) return "오늘";
  if (diff === 1) return "내일";
  return diff > 0 ? `D-${diff}` : `${-diff}일 지남`;
}

/** "11월 10일 (화)" */
export function dateWithDay(s: string): string {
  const d = parseYmd(s);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})`;
}

/** 보고 있는 달을 부르는 말 — 지금 달이면 "이번 달", 아니면 "12월" (빈 상태·제목에서 다른 달을 "이번 달"이라 하지 않게) */
export function monthName(key: string, current: string): string {
  return key === current ? "이번 달" : monthLabel(key);
}

export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  const thisYear = new Date().getFullYear();
  return y === thisYear ? `${m}월` : `${y}년 ${m}월`;
}

/** "12월 16일" */
export function monthDay(s: string): string {
  const d = parseYmd(s);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

/** "화요일" */
export function weekday(s: string): string {
  return `${WEEK[parseYmd(s).getDay()]}요일`;
}

export function shortDate(s: string): string {
  const d = parseYmd(s);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function timeAgo(iso: string): string {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "방금";
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`;
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/** 입력창의 "1,234,000" 같은 문자열을 숫자로 */
export function parseAmount(s: string): number {
  const n = Number(s.replace(/[^\d]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

/* ---------- 조사 ---------- */

function jong(word: string): number {
  const c = word.trim().slice(-1).charCodeAt(0);
  if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28;
  // 숫자·영문: 받침 있는 것처럼 읽히는 경우만 대충 맞춘다
  return /[136780lmnLMN]$/.test(word.trim()) ? 1 : 0;
}

/** 으로/로 */
export function ro(word: string): string {
  const j = jong(word);
  return `${word}${j === 0 || j === 8 ? "로" : "으로"}`;
}
/** 이/가 */
export function iga(word: string): string {
  return `${word}${jong(word) === 0 ? "가" : "이"}`;
}
/** 을/를 */
export function eul(word: string): string {
  return `${word}${jong(word) === 0 ? "를" : "을"}`;
}
/** 은/는 */
export function eun(word: string): string {
  return `${word}${jong(word) === 0 ? "는" : "은"}`;
}
/** 라서/이라서 */
export function rase(word: string): string {
  return `${word}${jong(word) === 0 ? "라서" : "이라서"}`;
}
