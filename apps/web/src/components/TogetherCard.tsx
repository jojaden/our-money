"use client";

import { useState } from "react";
import Link from "next/link";
import { monthRow } from "@/lib/calc";
import { monthLabel } from "@/lib/format";
import { useData } from "@/lib/store";
import { sharedSavingGoals } from "@/lib/together";
import { HouseSheet } from "./HouseSheet";
import { Progress } from "./ds/Progress";
import { Money } from "./ui";
import { Card, CardHeader } from "./ds/Card";
import { ListRow } from "./ds/ListRow";

/** 함께한 달 — 공동 저축 목표와 우리 집. 돌아보기는 달력 말일의 홈 알림에서 연다 */
export function TogetherCard({ month }: { month: string }) {
  const { data } = useData();
  const [houseOpen, setHouseOpen] = useState(false);
  const row = monthRow(data, month);
  if (!row) return null;

  const goals = sharedSavingGoals(data, month);

  return (
    <section className="group" aria-labelledby="together-h">
      <div className="group-head">
        <h2 id="together-h">함께한 {monthLabel(month)}</h2>
        <button type="button" className="aside" onClick={() => setHouseOpen(true)}>우리 집</button>
      </div>
      <Card>
        <CardHeader title="공동 저축 목표" aside={<Link className="aside" href="/plan">플랜 보기</Link>} />
        {goals.length ? (
          <div className="rows">
            {goals.map((goal) => (
              <ListRow key={goal.id}>
                <div style={{ minWidth: 0, width: "100%" }}>
                  <div className="t">{goal.name}</div>
                  <div className="s wrap"><Money value={goal.saved} /> 모았어요 · 목표 <Money value={goal.target} /></div>
                  <Progress thin value={goal.saved / goal.target} />
                  <div className="s wrap">{goal.saved >= goal.target ? "목표 달성" : <>목표까지 <Money value={goal.target - goal.saved} /></>}</div>
                </div>
              </ListRow>
            ))}
          </div>
        ) : <p className="empty">공동 저축 목표가 없어요.</p>}
      </Card>
      <HouseSheet data={data} month={month} open={houseOpen} onOpenChange={setHouseOpen} />
    </section>
  );
}
