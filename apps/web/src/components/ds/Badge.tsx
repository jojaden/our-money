/**
 * 숫자 알약(count)과 점(dot).
 * count: 칩·제목 곁의 개수는 글의 일부라 그대로 읽힌다. variant="alert" 는 벨 위의 빨간 개수 — 읽을 이름은 벨 버튼이 이미 갖고 있어 장식으로 둔다(max 를 넘으면 "9+").
 * dot: label 이 있으면 그 뜻을 읽히고, 없으면 장식이다.
 */
export function Badge(props: { count: number; max?: number; variant?: "count" | "alert" } | { dot: true; label?: string }) {
  if ("dot" in props) {
    return props.label ? <i className="dot" role="img" aria-label={props.label} /> : <i className="dot" aria-hidden="true" />;
  }
  const { count, max, variant = "count" } = props;
  const shown = max !== undefined && count > max ? `${max}+` : count;
  return variant === "alert" ? (
    <span className="badge num" aria-hidden="true">
      {shown}
    </span>
  ) : (
    <span className="count">{shown}</span>
  );
}
