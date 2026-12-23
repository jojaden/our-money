/** 저장된 순서에서 모르는 이름은 빼고, 빠진 카드는 기본 자리에 넣는다 */
export function normalize(saved: string[] | undefined, defaults: string[]): string[] {
  // 저장된 값이 배열이 아니면(손상) 처음 순서로
  const out = (Array.isArray(saved) ? saved : []).filter((k, i, a) => typeof k === "string" && defaults.includes(k) && a.indexOf(k) === i);
  defaults.forEach((k, i) => {
    if (!out.includes(k)) out.splice(Math.min(i, out.length), 0, k);
  });
  return out;
}
