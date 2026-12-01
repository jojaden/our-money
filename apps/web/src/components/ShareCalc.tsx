"use client";

import Link from "next/link";
import type { Month, MonthItem, Person, Settings } from "@/lib/types";
import { lanes, nameOf, personalOf, ratioA } from "@/lib/calc";
import { num } from "@/lib/format";
import { PersonGlyph } from "./ui";

const MODE_TEXT = {
  fixed: "정한 비율로 나눠요.",
  income: "그달 월급 비율로 나눠요.",
  residual: "월급에서 각자 고정비·저축을 빼고 남는 돈 비율로 나눠요. 항목을 바꾸면 비율도 바로 따라 바뀌어요.",
} as const;

/**
 * 공동비 나누기 (docs/design-system/components/SplitBar › 공동비 나누기) — 두 사람을 나란히 놓고
 * 월급 − 개인 고정비·저축 = 남는 돈 − 공동 몫 − 용돈 = 쓸 수 있는 돈 을 한 표로 보여 준다.
 * 모든 줄은 lanes()·personalOf() 에서 만들어 더하면 맞는다 (쓸 수 있는 돈 = 월급이 나뉘는 곳의 남음).
 */
export function ShareCalc({ s, m, items }: { s: Settings; m: Month; items: MonthItem[] }) {
  const ls = lanes(s, m, items);
  const people: Person[] = ["a", "b"];
  const col = (p: Person) => {
    const l = ls.find((x) => x.person === p)!;
    const personal = personalOf(items, p);
    return {
      income: l.income,
      personal,
      base: l.income - personal,
      joint: l.jointShare,
      // 용돈 (한 사람 몫 생활비가 있으면 그것도) — 남은 배분을 모두 여기에 두어 합이 맞게
      other: l.allocated - personal - l.jointShare,
      left: l.left,
    };
  };
  const c = { a: col("a"), b: col("b") };
  const pa = Math.round(ratioA(s, m, items) * 100);
  // 다른 방식일 때 남는 돈 비율이면 어떻게 되는지 (설정에서 바꿔 볼 수 있게)
  const residualA = s.split_mode === "residual" ? pa : Math.round(ratioA({ ...s, split_mode: "residual" }, m, items) * 100);
  // 쓸 수 있는 돈이 모자란 사람 — 상대가 남는 돈으로 채울 수 있으면 보낼 금액을, 둘 다 모자라면 합계를 말한다
  const short = people.find((p) => c[p].left < 0);
  const other = short ? (short === "a" ? "b" : "a") : null;

  const rows: { key: keyof typeof c.a; label: string; sign?: "−" | "="; strong?: boolean }[] = [
    { key: "income", label: "월급" },
    { key: "personal", label: "개인 고정비·저축", sign: "−" },
    { key: "base", label: "남는 돈", sign: "=", strong: true },
    { key: "joint", label: `공동 몫`, sign: "−" },
    { key: "other", label: "용돈", sign: "−" },
    { key: "left", label: "쓸 수 있는 돈", sign: "=", strong: true },
  ];

  return (
    <div className="share">
      <table className="share-table">
        <caption className="sr-only">두 사람이 공동비를 나눠 내고 남는 돈</caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">항목</span>
            </th>
            {people.map((p) => (
              <th scope="col" key={p}>
                <span className="share-who">
                  <PersonGlyph owner={p} />
                  {nameOf(s, p)}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={r.strong ? "strong" : undefined}>
              <th scope="row">
                {r.sign && <span className="sign" aria-hidden="true">{r.sign}</span>}
                {r.label}
                {r.key === "joint" && <span className="pct"> {pa} : {100 - pa}</span>}
              </th>
              {people.map((p) => {
                const v = c[p][r.key];
                return (
                  <td key={p} className={`num${v < 0 ? " neg" : ""}`}>
                    {v === 0 && !r.strong ? <span className="faint">–</span> : num(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="share-note">
        {MODE_TEXT[s.split_mode]}
        {s.split_mode !== "residual" && residualA !== pa && (
          <>
            {" "}남는 돈 비율이면 {residualA} : {100 - residualA}이에요.{" "}
            <Link href="/settings/?s=split">분담 방식 바꾸기</Link>
          </>
        )}
      </p>
      {short && other && (
        <p className="share-note warn">
          {c[other].left >= -c[short].left
            ? `${nameOf(s, short)} 쪽이 ${num(-c[short].left)}원 모자라요. ${nameOf(s, other)} → ${nameOf(s, short)} ${num(-c[short].left)}원을 보내면 둘 다 모자라지 않아요.`
            : `두 사람 합쳐 ${num(-(c.a.left + c.b.left))}원 모자라요. 항목 금액을 줄여야 해요.`}
        </p>
      )}
    </div>
  );
}
