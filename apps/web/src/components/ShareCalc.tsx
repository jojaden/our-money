"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { Month, MonthItem, Person, Settings } from "@/lib/types";
import { itemRows, lanes, nameOf, personalOf, ratioA, split } from "@/lib/calc";
import { num } from "@/lib/format";
import { useData } from "@/lib/store";
import { PersonGlyph, radioKeys, radioTab } from "./ui";

type Mode = Settings["split_mode"];

/**
 * 공동비 나누기 시트 (docs/design-system/components/ShareCalc) — 플랜 '월급이 나뉘는 곳' 머리의 '공동비 53 : 47 ›'로 연다.
 * 공동 항목을 다 적은 뒤 여기서 나누는 방법을 고른다.
 * 1) 세 방식(정한 비율 · 월급 비율 · 남는 돈)을 그달 금액으로 나란히 보여 주고 바로 고른다 (settings.split_mode)
 * 2) 고른 방식으로 두 사람을 나란히: 월급 − 개인 고정비·저축 = 남는 돈 − 공동 몫 − 용돈 = 쓸 수 있는 돈
 *    모든 줄은 lanes()·personalOf() 에서 만들어 더하면 맞는다 (쓸 수 있는 돈 = 월급이 나뉘는 곳의 남음)
 * 3) 공동 항목마다 비율대로인지 직접 나눴는지 — 누르면 항목 시트에서 이 항목만 직접 나눈다
 */
export function ShareCalc({ s, m, items, onOpenItem }: { s: Settings; m: Month; items: MonthItem[]; onOpenItem: (item: MonthItem) => void }) {
  const { upsert, toast } = useData();
  // 공동 항목 목록은 길어서 접어 둔다 (한 항목만 직접 나눌 때만 펼친다)
  const [listOpen, setListOpen] = useState(false);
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
  const rA = ratioA(s, m, items);
  const pa = Math.round(rA * 100);
  // 쓸 수 있는 돈이 모자란 사람 — 상대가 남는 돈으로 채울 수 있으면 보낼 금액을, 둘 다 모자라면 합계를 말한다
  const short = people.find((p) => c[p].left < 0);
  const other = short ? (short === "a" ? "b" : "a") : null;

  // 비율로 나누는 공동 항목(직접 나눈 항목은 빼고) — 세 방식을 이 합계로 견준다
  const rows = itemRows(items).filter((r) => r.partner || r.item.payer === "joint");
  const ratioRows = rows.filter((r) => !r.partner);
  const byRatio = ratioRows.reduce((a, r) => a + r.item.amount, 0);
  // 이체·표와 같은 금액이 나오게 항목마다 나눠 더한다 (합계를 한 번에 나누면 반올림이 1원씩 어긋난다)
  const shareAt = (r: number) =>
    ratioRows.reduce(
      (acc, x) => {
        const e = split(x.item.amount, r);
        return { a: acc.a + e.a, b: acc.b + e.b };
      },
      { a: 0, b: 0 },
    );
  const modes: { value: Mode; label: string; hint: string }[] = [
    { value: "fixed", label: s.ratio_a === 50 ? "반반" : "정한 비율", hint: "늘 같은 비율" },
    { value: "income", label: "월급 비율", hint: "그달 월급만큼" },
    { value: "residual", label: "남는 돈 비율", hint: "월급에서 개인 고정비·저축을 빼고" },
  ];
  const pick = async (v: Mode) => {
    if (v === s.split_mode) return;
    if (await upsert("settings", [{ ...s, split_mode: v }])) toast(`공동비를 ${modes.find((x) => x.value === v)!.label}로 나눠요`);
  };

  return (
    <div className="share">
      <p className="share-q">
        공동 항목 <b className="num">{num(byRatio)}원</b>을 어떻게 나눌까요?
      </p>
      <div className="share-modes" role="radiogroup" aria-label="공동비 나누는 방법" onKeyDown={radioKeys}>
        {modes.map((o, i) => {
          const on = o.value === s.split_mode;
          const r = ratioA({ ...s, split_mode: o.value }, m, items);
          const p = Math.round(r * 100);
          const each = shareAt(r);
          return (
            <button key={o.value} type="button" role="radio" aria-checked={on} tabIndex={radioTab(on, i, true)} className="share-mode" onClick={() => void pick(o.value)}>
              <span className="dot" aria-hidden="true" />
              <span className="t">
                {o.label} <span className="pct num">{p} : {100 - p}</span>
                <span className="s">{o.hint}</span>
              </span>
              <span className="each num">
                <span>
                  {nameOf(s, "a")} {num(each.a)}
                </span>
                <span>
                  {nameOf(s, "b")} {num(each.b)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {s.split_mode === "fixed" && (
        <p className="share-note">
          <Link href="/settings/?s=split">비율 바꾸기</Link>
        </p>
      )}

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
          {(
            [
              { key: "income", label: "월급" },
              { key: "personal", label: "개인 고정비·저축", sign: "−" },
              { key: "base", label: "남는 돈", sign: "=", strong: true },
              { key: "joint", label: "공동 몫", sign: "−" },
              { key: "other", label: "용돈", sign: "−" },
              { key: "left", label: "쓸 수 있는 돈", sign: "=", strong: true },
            ] as { key: keyof typeof c.a; label: string; sign?: "−" | "="; strong?: boolean }[]
          ).map((r) => (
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
      {short && other && (
        <p className="share-note warn">
          {c[other].left >= -c[short].left
            ? `${nameOf(s, short)} 쪽이 ${num(-c[short].left)}원 모자라요. ${nameOf(s, other)} → ${nameOf(s, short)} ${num(-c[short].left)}원을 보내면 둘 다 모자라지 않아요.`
            : `두 사람 합쳐 ${num(-(c.a.left + c.b.left))}원 모자라요. 항목 금액을 줄여야 해요.`}
        </p>
      )}

      {rows.length > 0 && (
        <div className="share-items">
          <button type="button" className="fold-row" aria-expanded={listOpen} onClick={() => setListOpen((v) => !v)}>
            <span className="fold-t">항목마다 보기 · {rows.length}개{rows.length > ratioRows.length ? ` (직접 ${rows.length - ratioRows.length}개)` : ""}</span>
            <span className="fold-a">
              {listOpen ? "접기" : "펼치기"}
              <ChevronDown aria-hidden="true" />
            </span>
          </button>
          {listOpen && <p className="share-sub">누르면 이 항목만 직접 나눠요</p>}
          {listOpen && (
          <div className="rows">
            {rows.map(({ item, partner }) => {
              const each = partner ? { a: item.amount, b: partner.amount } : split(item.amount, rA);
              return (
                <button type="button" className="row no-lead share-item" key={item.id} onClick={() => onOpenItem(item)}>
                  <div style={{ minWidth: 0 }}>
                    <div className="t">{item.name}</div>
                    {/* 비율대로가 기본이라 직접 나눈 항목에만 표시한다 (폰에서 잘리지 않게) */}
                    <div className="s num">
                      {partner ? "직접 · " : ""}
                      {nameOf(s, "a")} {num(each.a)} · {nameOf(s, "b")} {num(each.b)}
                    </div>
                  </div>
                  <div className="r">
                    <span className="num">{num(partner ? item.amount + partner.amount : item.amount)}원</span>
                    <ChevronRight aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>
          )}
        </div>
      )}
    </div>
  );
}
