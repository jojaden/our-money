"use client";

import { useState } from "react";
import Link from "next/link";
import { monthRow, nameOf } from "@/lib/calc";
import { categoryName } from "@/lib/categories";
import { monthLabel, num, shortDate } from "@/lib/format";
import { useData } from "@/lib/store";
import { jointSpendingChoices, sharedSavingGoals } from "@/lib/together";
import type { Spending } from "@/lib/types";
import { HouseSheet } from "./HouseSheet";
import { Progress } from "./ds/Progress";
import { TogetherRecapButton } from "./TogetherRecap";
import { Money } from "./ui";
import { Tag } from "./ds/Tag";

export function TogetherCard({ month }: { month: string }) {
  const { data, me, batch, toast } = useData();
  const [saving, setSaving] = useState(false);
  const [houseOpen, setHouseOpen] = useState(false);
  const row = monthRow(data, month);
  if (!row) return null;

  const goals = sharedSavingGoals(data, month);
  const choices = jointSpendingChoices(data, month);
  const partner = me === "a" ? "b" : "a";
  const partnerChoice = choices[partner];
  const partnerName = nameOf(data.settings, partner);
  const spendingName = (spending: Spending) => spending.memo || categoryName(data.categories, spending.category_id) || "공동 지출";

  const choose = async (id: string) => {
    if (saving || (id && !choices.options.some((option) => option.id === id))) return;
    setSaving(true);
    try {
      const column = me === "a" ? "favorite_a" : "favorite_b";
      const save = (favorite: string | null) => batch([{ table: "months", op: "upsert", rows: [{ id: month, rev: row.rev, [column]: favorite }] }]);
      if (await save(id || null)) {
        toast(id ? "잘 쓴 공동 지출을 골랐어요" : "지출 선택을 해제했어요", () => void save(row[column] ?? null));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="group" aria-labelledby="together-h">
      <div className="group-head">
        <h2 id="together-h">함께한 {monthLabel(month)}</h2>
        <button type="button" className="aside" onClick={() => setHouseOpen(true)}>우리 집</button>
      </div>
      <div className="card">
        <div className="card-head">
          <h3>공동 저축 목표</h3>
          <Link className="aside" href="/plan">플랜 보기</Link>
        </div>
        {goals.length ? (
          <div className="rows">
            {goals.map((goal) => (
              <div className="row no-lead" key={goal.id}>
                <div style={{ minWidth: 0, width: "100%" }}>
                  <div className="t">{goal.name}</div>
                  <div className="s wrap"><Money value={goal.saved} /> 모았어요 · 목표 <Money value={goal.target} /></div>
                  <Progress thin value={goal.saved / goal.target} />
                  <div className="s wrap">{goal.saved >= goal.target ? "목표 달성" : <>목표까지 <Money value={goal.target - goal.saved} /></>}</div>
                </div>
              </div>
            ))}
          </div>
        ) : <p className="empty">공동 저축 목표가 없어요.</p>}
      </div>
      <div className="card" style={{ marginTop: "var(--gap)" }}>
        <div className="card-head"><h3>잘 쓴 공동 지출</h3></div>
        {choices.options.length ? (
          <>
            <div className="field">
              <label htmlFor="together-choice">내가 고른 지출</label>
              <select id="together-choice" className="select" value={choices[me]?.id ?? ""} disabled={saving} onChange={(event) => void choose(event.target.value)}>
                <option value="">{choices[me] ? "선택 해제" : "지출 하나 고르기"}</option>
                {choices.options.map((option) => (
                  <option value={option.id} key={option.id}>{shortDate(option.date)} · {spendingName(option)} · {num(option.amount)}원</option>
                ))}
              </select>
            </div>
            <div className="card-foot" aria-live="polite">
              {choices.match ? (
                <span className="s"><Tag tone="positive">둘 다 같은 지출을 골랐어요</Tag> {spendingName(choices.match)}</span>
              ) : (
                <span className="s">{partnerName}{partnerChoice ? `의 선택 · ${spendingName(partnerChoice)}` : "의 선택이 아직 없어요"}</span>
              )}
            </div>
          </>
        ) : <p className="empty">고를 수 있는 공동 지출이 없어요.</p>}
      </div>
      <TogetherRecapButton month={month} />
      <HouseSheet data={data} month={month} open={houseOpen} onOpenChange={setHouseOpen} />
    </section>
  );
}
