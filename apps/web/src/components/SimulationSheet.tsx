"use client";

import { useState } from "react";
import { itemsOf, nameOf, ratioA } from "@/lib/calc";
import { shortDate } from "@/lib/format";
import { simulatePlan } from "@/lib/simulation";
import type { Data, Month } from "@/lib/types";
import { Input } from "./ds/Input";
import { Label } from "./ds/Label";
import { Money } from "./ui";
import { Sheet } from "./ds/Sheet";
import { ListRow } from "./ds/ListRow";

export function SimulationSheet({ open, onOpenChange, data, month, today }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: Data;
  month: Month;
  today: string;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="가정 계산" page>
      <SimulationBody key={month.id} data={data} month={month} today={today} />
    </Sheet>
  );
}

function SimulationBody({ data, month, today }: { data: Data; month: Month; today: string }) {
  const [purchase, setPurchase] = useState("");
  const [ratio, setRatio] = useState("");
  const nameA = nameOf(data.settings, "a");
  const nameB = nameOf(data.settings, "b");
  const amount = Number(purchase.replaceAll(",", ""));
  const validAmount = purchase === "" || (/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(purchase) && Number.isSafeInteger(amount));
  const fixedRatio = ratio === "" ? null : Number(ratio);
  const validRatio = fixedRatio === null || (/^\d+$/.test(ratio) && fixedRatio <= 100);
  const currentRatio = ratioA(data.settings, month, itemsOf(data, month.id));
  const result = validAmount && validRatio ? simulatePlan(data, month, today, amount, fixedRatio) : null;
  const accountName = (id: string | null) => id ? data.accounts.find((a) => a.id === id)?.name ?? "삭제된 계좌" : "계좌 미지정";

  return (
    <>
      <p className="help field-alone">공동 생활비 구매와 분담률을 미리 계산해요. 입력한 내용은 시트를 닫으면 사라져요.</p>
      <div className="field" style={{ marginTop: 18 }}>
        <Label htmlFor="simulation-purchase">공동 생활비 일시불 구매 금액 (원)</Label>
        <Input id="simulation-purchase" className="input" inputMode="numeric" value={purchase} placeholder="0" onChange={(e) => setPurchase(e.target.value)} error={!validAmount ? "simulation-purchase-error" : undefined} />
        {!validAmount && <span className="help error" id="simulation-purchase-error">구매 금액을 원 단위 숫자로 입력해 주세요.</span>}
      </div>
      <div className="field">
        <Label htmlFor="simulation-ratio">{nameA}의 공동 분담률 (%)</Label>
        <Input id="simulation-ratio" className="input" inputMode="numeric" value={ratio} placeholder="현재 분담률 유지" onChange={(e) => setRatio(e.target.value)} aria-describedby="simulation-ratio-help" error={!validRatio ? "simulation-ratio-error" : undefined} />
        <span className="help" id="simulation-ratio-help">현재 약 {Math.round(currentRatio * 1000) / 10}%예요. 값을 넣으면 고정 분담률로 계산해요.</span>
        {fixedRatio !== null && validRatio && <span className="help">{nameB}의 몫은 {100 - fixedRatio}%예요.</span>}
        {!validRatio && <span className="help error" id="simulation-ratio-error">0부터 100까지의 정수를 입력해 주세요.</span>}
      </div>

      {result && (
        <>
          <section className="group" style={{ marginTop: 24 }} aria-labelledby="simulation-living">
            <div className="group-head">
              <h2 id="simulation-living">공동 생활비</h2>
            </div>
            <p className="help field-alone">{shortDate(result.date)}부터 남은 {result.before.living.daysLeft}일 · 일정 예약 <Money value={result.before.living.reserved} /></p>
            <div className="rows">
              <Comparison label="하루에 쓸 수 있는 돈" before={result.before.living.perDay ?? 0} after={result.after.living.perDay ?? 0} />
              <Comparison label="일상 가용액" before={result.before.living.available} after={result.after.living.available} />
            </div>
          </section>
          <section className="group" style={{ marginTop: 24 }} aria-labelledby="simulation-lanes">
            <div className="group-head">
              <h2 id="simulation-lanes">플랜 배분 후 각자 남는 돈</h2>
            </div>
            <div className="rows">
              {result.before.lanes.map((lane, i) => (
                <Comparison key={lane.person} label={nameOf(data.settings, lane.person)} before={lane.left} after={result.after.lanes[i].left} />
              ))}
            </div>
          </section>
          <section className="group" style={{ marginTop: 24 }} aria-labelledby="simulation-routes">
            <div className="group-head">
              <h2 id="simulation-routes">월급 이체 변화</h2>
            </div>
            {!result.routes.length && <p className="help field-alone">금액이 달라진 이체 경로가 없어요.</p>}
            <div className="rows">
              {result.routes.map(({ route, before, after }) => (
                <Comparison key={route.id} label={`${nameOf(data.settings, route.person)} · ${accountName(route.from)} → ${accountName(route.to)}`} before={before} after={after} />
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );
}

function Comparison({ label, before, after }: { label: string; before: number; after: number }) {
  return (
    <ListRow trail={before !== after && <div className="r"><Money value={after - before} sign /></div>}>
      <div>
        <div className="t">{label}</div>
        <div className="s">현재 <Money value={before} /> → 가정 <Money value={after} /></div>
      </div>
    </ListRow>
  );
}
