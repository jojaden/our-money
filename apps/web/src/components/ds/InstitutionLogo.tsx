import { logoOf } from "@/lib/institutions";
import type { Owner } from "@/lib/types";
import { PersonMark } from "./PersonMark";
import { institutionInitial } from "./logic";

export type InstitutionLogoSize = 18 | 28 | 36;

// 기관 이름이 비었을 때 사람 표시가 타일 자리에 들어가는 크기
const BARE_MARK = { 18: 16, 28: 24, 36: 24 } as const;

/**
 * 기관 로고 — 둥근 사각형 타일(원형인 사람 표시와 모양으로 갈린다). 로고가 있으면 그림, 없으면 이름 첫 글자.
 * owner 를 주면 오른쪽 아래 귀퉁이에 사람 표시 16. 곁에 기관·카드 이름이 보이므로 장식(aria-hidden)이다.
 * 이름이 비면 owner 의 사람 표시만(통장·카드를 막 만들 때), owner 도 없으면 빈 타일.
 */
export function InstitutionLogo({ name, size, owner, className }: { name: string; size: InstitutionLogoSize; owner?: Owner; className?: string }) {
  const trimmed = name.trim();
  const logo = trimmed ? logoOf(trimmed) : null;
  const cls = `inst-logo s${size}${className ? ` ${className}` : ""}`;
  if (!trimmed && owner) {
    return (
      <span className={`${cls} bare`} aria-hidden="true">
        <PersonMark owner={owner} size={BARE_MARK[size]} />
      </span>
    );
  }
  return (
    <span className={cls} aria-hidden="true">
      <span className="inst-tile">
        {/* 정적 내보내기라 next/image 최적화가 없다 — 96px 파일을 그대로 */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logo ? <img src={logo} alt="" width={size} height={size} decoding="async" /> : <span>{institutionInitial(trimmed)}</span>}
      </span>
      {owner && <PersonMark owner={owner} size={16} className="inst-corner" />}
    </span>
  );
}
