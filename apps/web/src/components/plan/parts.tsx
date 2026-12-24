"use client";

import type { ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { Data, Person } from "@/lib/types";
import { nameOf } from "@/lib/calc";
import { ro, shortDate } from "@/lib/format";
import type { FlowRow } from "@/lib/plan";
import { Money } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";
import { PersonMark } from "@/components/ds/PersonMark";

/** 플랜 등록 화면의 이름표 + 흰 묶음 */
export function Block({ title, children, note }: { title?: string; children: ReactNode; note?: ReactNode }) {
  return (
    <section className="pl-block">
      {title && <h3>{title}</h3>}
      <div className="pl-group">{children}</div>
      {note && <p className="pl-note">{note}</p>}
    </section>
  );
}

/** 이름 — 값 한 줄. onClick 이 있으면 누르면 바뀌는 줄, open 을 주면 바로 아래로 칸이 펼쳐진다 */
export function Pair({ label, children, strong, onClick, open }: { label: ReactNode; children: ReactNode; strong?: boolean; onClick?: () => void; open?: boolean }) {
  const kids = (
    <>
      <span className="k">{label}</span>
      <span className="v">{children}</span>
      {onClick && <Icon icon={open === undefined ? ChevronRight : ChevronDown} size={16} className="chev" />}
    </>
  );
  const cls = `pl-pair${strong ? " strong" : ""}`;
  return onClick ? (
    <button type="button" className={cls} onClick={onClick} aria-expanded={open}>
      {kids}
    </button>
  ) : (
    <div className={cls}>{kids}</div>
  );
}

/** 이렇게 옮겨요 — 언제 · 어디에서 / 어디로 / 얼마 */
export function Flow({ rows, title = "이렇게 옮겨요", note }: { rows: FlowRow[]; title?: string; note?: ReactNode }) {
  if (rows.length === 0) return null;
  return (
    <section className="pl-block">
      <h3>{title}</h3>
      <ol className="pl-group pl-flow">
        {rows.map((r, i) => (
          <li key={i}>
            <div>
              <span className="s">
                {r.date && `${shortDate(r.date)}${r.until ? "까지" : ""} · `}
                {r.from}에서
              </span>
              <span className="t">{r.to ? ro(r.to) : r.how}</span>
            </div>
            <Money value={r.amount} />
          </li>
        ))}
      </ol>
      {note && <p className="pl-note">{note}</p>}
    </section>
  );
}

/** 저장하면 남는 돈 — 두 사람. 모자라면 빨간 음수 */
export function Left({ data, left, title = "저장하면 남는 돈", note }: { data: Data; left: Record<Person, number>; title?: string; note?: ReactNode }) {
  return (
    <section className="pl-block" aria-live="polite">
      <h3>{title}</h3>
      <div className="pl-group">
        {(["a", "b"] as const).map((p) => (
          <div className="pl-pair" key={p}>
            <span className="k">
              <PersonMark owner={p} size={24} />
              {nameOf(data.settings, p)}
            </span>
            <span className="v">
              <Money value={left[p]} className={left[p] < 0 ? "neg" : ""} />
            </span>
          </div>
        ))}
      </div>
      {note && <p className="pl-note">{note}</p>}
    </section>
  );
}
