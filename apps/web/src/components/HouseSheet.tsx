"use client";

import { useState } from "react";
import { categoryName } from "@/lib/categories";
import { monthLabel, shortDate } from "@/lib/format";
import { houseAchievements } from "@/lib/house";
import type { Data } from "@/lib/types";
import { Money } from "./ui";
import { Sheet } from "./ds/Sheet";
import { Segmented } from "./ds/Segmented";

const ROOFS = {
  clay: { fill: "#a85444", label: "벽돌색" },
  moss: { fill: "#4d6756", label: "이끼색" },
  blue: { fill: "#4d5d82", label: "남색" },
};
type Roof = keyof typeof ROOFS;
type Ornament = "plant" | "stone";
type Style = { roof: Roof; ornament: Ornament };
const STYLE_KEY = "our-money-house-style";

function readStyle(): Style {
  try {
    const stored = JSON.parse(localStorage.getItem(STYLE_KEY) ?? "null");
    return {
      roof: stored?.roof === "moss" || stored?.roof === "blue" ? stored.roof : "clay",
      ornament: stored?.ornament === "stone" ? "stone" : "plant",
    };
  } catch {
    return { roof: "clay", ornament: "plant" };
  }
}

export function HouseSheet({ data, month, open, onOpenChange }: {
  data: Data;
  month: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="우리 집">
      {open && <HouseBody data={data} month={month} />}
    </Sheet>
  );
}

function HouseBody({ data, month }: { data: Data; month: string }) {
  const [style, setStyle] = useState(readStyle);
  const [storageFailed, setStorageFailed] = useState(false);
  const { goals, spending, closedAt } = houseAchievements(data, month);
  const closed = closedAt ? new Date(closedAt) : null;

  function decorate(next: Style) {
    setStyle(next);
    try {
      localStorage.setItem(STYLE_KEY, JSON.stringify(next));
      setStorageFailed(false);
    } catch {
      setStorageFailed(true);
    }
  }

  return (
    <>
      <HouseIllustration style={style} trophy={goals.length > 0} photo={Boolean(spending)} lantern={Boolean(closed)} />
      <section className="group" aria-labelledby="house-achievements">
        <div className="group-head"><h2 id="house-achievements">{monthLabel(month)} 함께 이룬 일</h2></div>
        {goals.length || spending || closed ? (
          <ul className="rows" style={{ padding: 0, margin: 0, listStyle: "none" }}>
            {goals.map((goal) => (
              <li className="row no-lead" key={goal.id}>
                <div>
                  <div className="t">{goal.name}</div>
                  <div className="s wrap">트로피 · 공동 저축 목표 <Money value={goal.target} /> 달성</div>
                </div>
              </li>
            ))}
            {spending && (
              <li className="row no-lead">
                <div>
                  <div className="t">{spending.memo || categoryName(data.categories, spending.category_id) || "공동 지출"}</div>
                  <div className="s wrap">사진 · 둘이 고른 지출 · {shortDate(spending.date)} · <Money value={spending.amount} /></div>
                </div>
              </li>
            )}
            {closed && (
              <li className="row no-lead">
                <div>
                  <div className="t">{monthLabel(month)} 가계부 마감</div>
                  <div className="s wrap">등불 · {closed.getMonth() + 1}월 {closed.getDate()}일에 마감했어요</div>
                </div>
              </li>
            )}
          </ul>
        ) : <p className="empty">이 달에 함께 이룬 일이 생기면 집에 소품을 놓아요.</p>}
      </section>
      <details style={{ marginTop: 20 }}>
        <summary className="aside" style={{ cursor: "pointer" }}>집 꾸미기</summary>
        <p className="help" aria-live="polite" style={{ marginTop: 8 }}>
          {storageFailed ? "꾸미기 설정을 이 기기에 저장할 수 없어요." : "지붕 색과 정원 소품은 이 기기에만 저장돼요."}
        </p>
        <div className="field">
          <span className="help">지붕 색</span>
          <Segmented label="지붕 색" value={style.roof} onChange={(roof) => decorate({ ...style, roof })} options={[
            { value: "clay", label: ROOFS.clay.label },
            { value: "moss", label: ROOFS.moss.label },
            { value: "blue", label: ROOFS.blue.label },
          ]} />
        </div>
        <div className="field">
          <span className="help">정원 소품</span>
          <Segmented label="정원 소품" value={style.ornament} onChange={(ornament) => decorate({ ...style, ornament })} options={[
            { value: "plant", label: "화분" },
            { value: "stone", label: "디딤돌" },
          ]} />
        </div>
      </details>
    </>
  );
}

function HouseIllustration({ style, trophy, photo, lantern }: { style: Style; trophy: boolean; photo: boolean; lantern: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 340 184" style={{ display: "block", width: "100%", maxWidth: 420, margin: "0 auto 16px", borderRadius: "var(--radius-card)" }}>
      <rect width="340" height="184" fill="#ede6d8" />
      <circle cx="260" cy="45" r="20" fill="#f6d9a5" />
      <path d="M0 115Q46 85 103 108T223 109T340 102V184H0Z" fill="#d6d8bb" />
      <path d="M0 134Q48 110 108 136T229 134T340 121V184H0Z" fill="#bfc5a6" />
      <path d="M0 156Q89 138 154 154T340 149V184H0Z" fill="#aeb994" />
      <path d="M166 148h26q3 19 37 36h-60q-14-18-3-36Z" fill="#e0cbae" />
      <ellipse cx="171" cy="152" rx="91" ry="8" fill="#748063" opacity=".28" />

      <path d="M208 45h16v39h-16z" fill="#bb917c" />
      <path d="M205 43h22v6h-22z" fill="#8d5c50" />
      <path d="M100 88l69-51 69 51v62H100Z" fill="#f6e6cc" />
      <path d="M100 91h138v8H100z" fill="#d8bb98" opacity=".5" />
      <path d="M85 91l83-62 86 62" fill="none" stroke={ROOFS[style.roof].fill} strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M98 81l70-51 73 53" fill="none" stroke="#fff1d1" strokeWidth="1" opacity=".55" />
      <circle cx="169" cy="66" r="9" fill="#b97f64" />
      <path d="M165 66h8m-4-4v8" stroke="#faebd6" strokeWidth="1.5" />
      <path d="M154 150v-31a16 16 0 0 1 32 0v31" fill="#8d6b56" />
      <path d="M159 150v-31a11 11 0 0 1 22 0v31" fill="#a98568" />
      <circle cx="177" cy="132" r="1.8" fill="#f5d290" />
      <path d="M150 151h40m-44 3h48" stroke="#785f50" strokeWidth="3" strokeLinecap="round" />
      <rect x="113" y="106" width="27" height="25" rx="2" fill="#c28f73" />
      <rect x="117" y="109" width="19" height="18" rx="1" fill="#798b80" />
      <path d="M126.5 109v18m-9.5-9h19" stroke="#f3d6ae" strokeWidth="1.2" />
      <path d="M111 130h31" stroke="#a66f5a" strokeWidth="3" strokeLinecap="round" />
      <rect x="198" y="106" width="27" height="25" rx="2" fill="#c28f73" />
      <rect x="202" y="109" width="19" height="18" rx="1" fill="#798b80" />
      <path d="M211.5 109v18m-9.5-9h19" stroke="#f3d6ae" strokeWidth="1.2" />
      <path d="M196 130h31" stroke="#a66f5a" strokeWidth="3" strokeLinecap="round" />

      {trophy && <g transform="translate(120 111)">
        <path d="M3 3H0a4 4 0 0 0 5 4m6-4h3a4 4 0 0 1-5 4" fill="none" stroke="#ffe6a2" strokeWidth="1.3" />
        <path d="M3 1h8v4a4 4 0 0 1-8 0Zm3 7h2v4h3v2H3v-2h3Z" fill="#ffe6a2" />
      </g>}
      {photo && <g transform="translate(204 110) rotate(7 7 7)">
        <rect width="14" height="16" rx="1" fill="#fff0d6" />
        <rect x="2" y="2" width="10" height="10" rx="1" fill="#9db1aa" />
        <path d="m2 12 4-5 3 3 2-2 1 4Z" fill="#4d6756" />
      </g>}
      {lantern && <g>
        <circle cx="194" cy="112" r="14" fill="#f2b95f" opacity=".22" />
        <path d="M191 105q3-5 6 0m-7 12h8" fill="none" stroke="#815548" strokeWidth="1.7" strokeLinecap="round" />
        <rect x="190" y="105" width="8" height="12" rx="2" fill="#ffdb82" stroke="#815548" strokeWidth="1.5" />
      </g>}
      {style.ornament === "plant" ? <g>
        <path d="M86 147q-1-17-14-15 1 11 14 15Zm0 0q3-15 13-14-2 11-13 14Zm0 0q-8-11 1-20 7 8-1 20Z" fill="#587359" />
        <path d="M78 146h16l-3 11H81Z" fill="#ac6b57" />
      </g> : <g fill="#e1d8c4" stroke="#9d967d" strokeWidth="1">
        <ellipse cx="89" cy="149" rx="10" ry="3.5" />
        <ellipse cx="78" cy="155" rx="7" ry="3" />
        <ellipse cx="96" cy="157" rx="8" ry="3" />
      </g>}
      <path d="M251 149l-5-9m5 9 5-12m-196 19-3-7m3 7 4-8m199 12-2-6m2 6 4-8" fill="none" stroke="#6f825f" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
