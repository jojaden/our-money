/**
 * 불러오는 동안의 자리. 바깥이 role="status" 로 한 번만 알리고 조각은 장식이다.
 * row 는 실제 목록 줄과 같은 높이(줄로 바뀔 때 흔들리지 않게). 움직임은 opacity 뿐이고 동작 줄이기에서는 멈춘다.
 */
export function Skeleton({ variant = "row", count = 3, label }: { variant?: "row" | "text" | "block"; count?: number; label: string }) {
  return (
    <div className={`skeleton-${variant}s`} role="status" aria-label={label}>
      {Array.from({ length: count }, (_, i) =>
        variant === "row" ? (
          <span className="skeleton-row" key={i} style={{ ["--i" as string]: i }} aria-hidden="true">
            <span className="sk sk-dot" />
            <span className="sk-lines">
              <span className="sk sk-t" />
              <span className="sk sk-s" />
            </span>
          </span>
        ) : (
          <span className={`sk sk-${variant}`} key={i} style={{ ["--i" as string]: i }} aria-hidden="true" />
        ),
      )}
    </div>
  );
}
