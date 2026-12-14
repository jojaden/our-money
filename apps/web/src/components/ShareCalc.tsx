"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { Month, MonthItem, Person, PlanItem, Settings } from "@/lib/types";
import { GROUP_LABEL } from "@/lib/types";
import { clearSecond, fundOf, itemRows, lanes, nameOf, partsOf, personalOf, ratioA, ROUND_FROM } from "@/lib/calc";
import { iga, num } from "@/lib/format";
import { useData } from "@/lib/store";
import { upsertOp } from "@/lib/repo";
import { haptic } from "@/lib/native";
import { Segmented } from "./ds/Segmented";
import { RadioGroup, radioTab } from "./ds/RadioGroup";
import { PersonMark } from "./ds/PersonMark";

type Mode = Settings["split_mode"];
/** 항목마다 고르는 값: 누가 다 낼지, 또는 비율로 나누기(공동 항목만) */
type Who = Person | "ratio";

/**
 * 누가 낼지 시트 (docs/design-system/components/ShareCalc) — 플랜 '월급이 나뉘는 곳'의 '누가 낼지 ›'로 연다.
 * 비율로 쪼개면 두 사람 사이로 돈이 쓸데없이 오가므로, 항목마다 누구 월급에서 다 낼지 고른다(funded_by, migrations/025).
 * 1) 맨 위: 두 사람의 쓸 수 있는 돈 — 목록을 굴려도 붙어 있고 고를 때마다 바뀐다
 * 2) 고정비·생활비·저축마다 [나눠서 | 현빈 | 예진] — 고르면 바로 저장. 상대의 개인 항목도 대신 낼 수 있다. 직접 나눈 항목은 항목 시트에서
 * 3) '나눠서'로 둔 공동 항목이 있을 때만 세 방식(정한 비율 · 월급 비율 · 남는 돈)으로 나눈다 — 몫은 5천·1천 원 단위로 끊는다(shareSplit)
 * 4) 맨 아래 접힌 '자세히 보기': 월급 − 내는 개인 고정비·저축 = 남는 돈 − 공동 몫 − 용돈 = 쓸 수 있는 돈 (lanes()·personalOf() 를 더하면 맞는다)
 */
export function ShareCalc({ s, m, items, onOpenItem }: { s: Settings; m: Month; items: MonthItem[]; onOpenItem: (item: MonthItem) => void }) {
  const { data, upsert, batch, toast } = useData();
  // 월급에서 무엇이 빠지는지 표는 접어 둔다 — 고르는 동안 볼 것은 맨 위 쓸 수 있는 돈
  const [tableOpen, setTableOpen] = useState(false);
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
  // 공동 몫의 실제 비율 (누가 낼지 정한 항목 포함)
  const jointAll = c.a.joint + c.b.joint;
  const pa = jointAll > 0 ? Math.round((c.a.joint / jointAll) * 100) : Math.round(rA * 100);
  // 쓸 수 있는 돈이 모자란 사람 — 상대가 남는 돈으로 채울 수 있으면 보낼 금액을, 둘 다 모자라면 합계를 말한다
  const short = people.find((p) => c[p].left < 0);
  const other = short ? (short === "a" ? "b" : "a") : null;

  // 누가 낼지 고를 항목: 고정비·생활비·저축 (용돈은 그 사람 몫). 나눠 낸 두 줄은 한 줄
  const rows = itemRows(items).filter((r) => r.item.group !== "allowance");
  // 비율로 나누는 공동 항목(직접 나누지 않았고 누가 낼지 안 정한 것) — 세 방식을 이 합계로 견준다
  const ratioRows = rows.filter((r) => !r.partner && fundOf(r.item) === "joint");
  const byRatio = ratioRows.reduce((a, r) => a + r.item.amount, 0);
  // 이체·표와 같은 금액이 나오게 항목마다 나눠 더한다 (합계를 한 번에 나누면 단위 반올림이 어긋난다)
  const shareAt = (r: number) =>
    ratioRows.reduce(
      (acc, x) => {
        const e = partsOf(m.id, x.item.amount, r);
        return { a: acc.a + e.a, b: acc.b + e.b };
      },
      { a: 0, b: 0 },
    );
  const modes: { value: Mode; label: string; hint: string }[] = [
    { value: "fixed", label: s.ratio_a === 50 ? "반반" : "정한 비율", hint: "늘 같은 비율" },
    { value: "income", label: "월급 비율", hint: "그달 월급만큼" },
    { value: "residual", label: "남는 돈 비율", hint: "월급에서 내는 고정비·저축을 빼고" },
  ];
  const pick = async (v: Mode) => {
    if (v === s.split_mode) return;
    if (await upsert("settings", [{ ...s, split_mode: v }])) toast(`공동비를 ${modes.find((x) => x.value === v)!.label}로 나눠요`);
  };

  // 누가 낼지: 플랜 항목과 이번 달 항목을 한 트랜잭션으로. 개인 항목을 주인에게 되돌리거나 공동 항목을 비율로 되돌리면 비운다
  const assign = (item: MonthItem, v: Who) => {
    const next = v === "ratio" || v === item.payer ? null : v;
    if ((item.funded_by ?? null) === next) return;
    haptic(8);
    const plan = item.plan_item_id ? data.plan_items.find((p) => p.id === item.plan_item_id) : undefined;
    // 한 사람이 내기로 하면 B 몫의 나가는 곳을 따로 둘 수 없다 (migrations/027 CHECK) — 함께 비운다
    const set = <T extends MonthItem | PlanItem>(x: T): T => (next === null ? { ...x, funded_by: next } : clearSecond({ ...x, funded_by: next }));
    void batch([...(plan ? [upsertOp("plan_items", [set(plan)])] : []), upsertOp("month_items", [set(item)])]);
  };

  const ratioPart = (
    <>
      <p className="share-q">
        누가 낼지 안 정한 공동 항목{" "}
        <b className="num">{num(byRatio)}원</b>을 어떻게 나눌까요?
      </p>
      <RadioGroup className="share-modes" aria-label="공동비 나누는 방법">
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
      </RadioGroup>
      <p className="share-note">
        {m.id >= ROUND_FROM ? `${nameOf(s, "a")} 몫을 5천 원(5만 원 미만 항목은 1천 원) 단위로 끊고 나머지가 ${nameOf(s, "b")} 몫이에요. ` : ""}
        {s.split_mode === "fixed" && <Link href="/settings/?s=split">비율 바꾸기</Link>}
      </p>
    </>
  );

  const table = (
    <>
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
                  <PersonMark owner={p} size={16} />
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
              { key: "personal", label: "내는 개인 고정비·저축", sign: "−" },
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
    </>
  );

  return (
    <div className="share">
      <p className="share-sub">항목마다 누구 월급에서 낼지 고르세요. 상대의 개인 항목도 대신 낼 수 있어요.</p>
      {/* 목록을 굴리는 동안 두 사람의 쓸 수 있는 돈이 위에 붙어 있다 (고를 때마다 바뀐다) */}
      <div className="share-live" aria-live="polite">
        {people.map((p) => (
          <span key={p} className={c[p].left < 0 ? "neg" : undefined}>
            <PersonMark owner={p} size={16} />
            {nameOf(s, p)} <b className="num">{num(c[p].left)}</b>
          </span>
        ))}
        <small>쓸 수 있는 돈</small>
      </div>
      {short && other && (
        <p className="share-note warn">
          {c[other].left >= -c[short].left
            ? `${nameOf(s, short)} 쪽이 ${num(-c[short].left)}원 모자라요. 아래에서 항목 몇 개를 ${iga(nameOf(s, other))} 내도록 바꿔 보세요.`
            : `두 사람 합쳐 ${num(-(c.a.left + c.b.left))}원 모자라요. 항목 금액을 줄여야 해요.`}
        </p>
      )}
      <ul className="share-assign">
        {rows.map(({ item, partner }) => {
          const total = partner ? item.amount + partner.amount : item.amount;
          const whose = partner || item.payer === "joint" ? "공동" : `${nameOf(s, item.payer)} 것`;
          return (
            <li key={item.id}>
              <div className="share-assign-top">
                <span className="t">{item.name}</span>
                <span className="num">{num(total)}원</span>
              </div>
              <div className="s">
                {GROUP_LABEL[item.group]} · {whose}
              </div>
              {partner ? (
                <button type="button" className="share-pair" onClick={() => onOpenItem(item)}>
                  <span className="num">
                    직접 나눔 · {nameOf(s, "a")} {num(item.amount)} · {nameOf(s, "b")} {num(partner.amount)}
                  </span>
                  <ChevronRight aria-hidden="true" />
                </button>
              ) : (
                <Segmented<Who>
                  label={`${item.name} 누가 낼지`}
                  value={item.funded_by ?? (item.payer === "joint" ? "ratio" : item.payer)}
                  options={[
                    ...(item.payer === "joint" ? [{ value: "ratio" as Who, label: `나눠서 ${Math.round(rA * 100)}:${100 - Math.round(rA * 100)}` }] : []),
                    { value: "a", label: nameOf(s, "a") },
                    { value: "b", label: nameOf(s, "b") },
                  ]}
                  onChange={(v) => assign(item, v)}
                />
              )}
            </li>
          );
        })}
      </ul>
      {rows.length === 0 && <p className="share-note">플랜에 고정비·생활비·저축을 넣으면 여기서 누가 낼지 골라요.</p>}

      {ratioRows.length > 0 && ratioPart}

      <button type="button" className="fold-row ruled" aria-expanded={tableOpen} onClick={() => setTableOpen((v) => !v)}>
        <span className="fold-t">자세히 보기 · 월급에서 무엇이 빠지나</span>
        <span className="fold-a">
          {tableOpen ? "접기" : "펼치기"}
          <ChevronDown aria-hidden="true" />
        </span>
      </button>
      {tableOpen && table}
    </div>
  );
}
