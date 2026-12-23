"use client";

import { useState } from "react";
import { monthRow, nameOf } from "@/lib/calc";
import { categoryName } from "@/lib/categories";
import { monthLabel, shortDate } from "@/lib/format";
import { useData } from "@/lib/store";
import { jointSpendingChoices, sharedSavingGoals } from "@/lib/together";
import type { Spending } from "@/lib/types";
import { HouseSheet } from "./HouseSheet";
import { Progress } from "./ds/Progress";
import { TogetherRecapButton } from "./TogetherRecap";
import { Money } from "./ui";
import { Tag } from "./ds/Tag";
import { ChevronRight, PiggyBank, Users } from "lucide-react";
import { Icon } from "./ds/Icon";
import { Sheet } from "./ds/Sheet";
import { ListRow } from "./ds/ListRow";

export function TogetherCard({ month }: { month: string }) {
  const { data, me, batch, toast } = useData();
  const [picking, setPicking] = useState(false);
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
        setPicking(false);
        toast(id ? "잘 쓴 공동 지출을 골랐어요" : "지출 선택을 해제했어요", () => void save(row[column] ?? null));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="home-together" aria-labelledby="together-h">
      <div className="group-head">
        <h2 id="together-h">함께한 {monthLabel(month)}</h2>
        <button type="button" className="aside" onClick={() => setHouseOpen(true)}>우리 집</button>
      </div>
      <div className="rows">
        {goals.map((goal) => (
          <ListRow key={goal.id} href="/plan/" lead={<span className="home-icon"><Icon icon={PiggyBank} /></span>} trail={<Icon icon={ChevronRight} size={16} />}>
            <div>
              <div className="t">{goal.name}</div>
              <div className="s wrap"><Money value={goal.target} /> 중 <Money value={goal.saved} /> 모았어요<br />{goal.saved >= goal.target ? "목표 달성" : <><Money value={goal.target - goal.saved} /> 남음</>}</div>
              <Progress thin value={goal.saved / goal.target} />
            </div>
          </ListRow>
        ))}
        {!goals.length && <ListRow href="/plan/" lead={<span className="home-icon"><Icon icon={PiggyBank} /></span>} trail={<Icon icon={ChevronRight} size={16} />}>
          <div className="t">공동 저축 목표 추가</div>
        </ListRow>}
        <ListRow onClick={() => !saving && choices.options.length && setPicking(true)} aria-disabled={!choices.options.length || saving}
          lead={<span className="home-icon"><Icon icon={Users} /></span>}
          trail={choices.options.length ? <div className="r">{choices[me] ? "바꾸기" : "고르기"} <Icon icon={ChevronRight} size={16} /></div> : null}>
          <div>
            <div className="t">잘 쓴 공동 지출</div>
            <div className="s wrap" aria-live="polite">
              {!choices.options.length ? "고를 수 있는 공동 지출이 없어요" : choices.match ? (
                <><Tag tone="positive">둘 다 같은 지출을 골랐어요</Tag> {spendingName(choices.match)}</>
              ) : (
                <>
                  {choices[me] && <>내 선택 · {spendingName(choices[me])}<br /></>}
                  {partnerName}{partnerChoice ? `의 선택 · ${spendingName(partnerChoice)}` : "의 선택이 아직 없어요"}
                </>
              )}
            </div>
          </div>
        </ListRow>
      </div>
      <Sheet open={picking} onOpenChange={setPicking} title="잘 쓴 공동 지출" keep={false}>
        <div className="rows">
          {choices[me] && <ListRow onClick={() => void choose("")} aria-disabled={saving}>선택 해제</ListRow>}
          {picking && choices.options.map((option) => (
            <ListRow key={option.id} onClick={() => choices[me]?.id !== option.id && void choose(option.id)} aria-disabled={saving || choices[me]?.id === option.id}
              trail={<div className="r"><Money value={option.amount} /></div>}>
              <div>
                <div className="t">{spendingName(option)}</div>
                <div className="s">{shortDate(option.date)}{choices[me]?.id === option.id && " · 내 선택"}</div>
              </div>
            </ListRow>
          ))}
        </div>
      </Sheet>
      <TogetherRecapButton month={month} />
      <HouseSheet data={data} month={month} open={houseOpen} onOpenChange={setHouseOpen} />
    </section>
  );
}
