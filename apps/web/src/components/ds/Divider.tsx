/** 구분선 — 늘 장식이다(<hr> 의 "주제가 바뀜" 뜻을 주지 않는다). inset 은 앞 표시 뒤(글자 시작점)부터, vertical 은 줄 안 세로 선 */
export function Divider({ inset = false, vertical = false }: { inset?: boolean; vertical?: boolean }) {
  return <span className={`divider${vertical ? " v" : ""}${inset ? " inset" : ""}`} aria-hidden="true" />;
}
