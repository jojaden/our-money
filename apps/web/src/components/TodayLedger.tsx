"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { useData } from "@/lib/store";
import type { Person } from "@/lib/types";
import { nameOf } from "@/lib/calc";
import { spendingVisual } from "@/lib/categories";
import { todayByPayer } from "@/lib/today";
import { Money } from "./ui";
import { CatGlyph } from "./CatGlyphs";
import { Icon } from "./ds/Icon";
import { PersonMark } from "./ds/PersonMark";
import { Sheet } from "./ds/Sheet";
import { EmptyState } from "./ds/EmptyState";
import { SpendRow, bucketOf } from "./SpendRow";

const PEOPLE: Person[] = ["a", "b"];

/**
 * 오늘 쓴 돈 — 두 사람이 한 장부의 양쪽 면을 나눠 쓴다(docs/design-system/components/TodayLedger).
 * 결제한 사람 기준 금액과 가장 최근 항목·건수만 두고 비율·순위는 두지 않는다. 면을 누르면 그 사람의 오늘 내역 시트.
 * 대표 금액(남은 공동 생활비)에서 이 합계를 다시 빼지 않는다 — 결제자 합계에는 용돈 지출도 들어 있다.
 */
export function TodayLedger() {
  const { data, today } = useData();
  const [who, setWho] = useState<Person | null>(null);
  // 닫히는 동안에도 마지막으로 연 사람을 그대로 보여 준다 (null 이 되자마자 바뀌면 닫히는 시트 내용이 바뀐다)
  const [shown, setShown] = useState<Person>("a");
  const s = data.settings;
  const days = todayByPayer(data.spendings, today);
  return (
    <section className="group flat today" aria-labelledby="today-h">
      <div className="group-head">
        <h2 id="today-h">오늘 쓴 돈</h2>
        <span className="today-total">
          <span className="sr-only">합계 </span>
          <Money value={days.a.total + days.b.total} />
        </span>
      </div>
      <div className="ledger">
        {PEOPLE.map((p) => {
          const day = days[p];
          const latest = day.items[0];
          const cat = latest && data.categories.find((c) => c.id === latest.category_id)?.name;
          return (
            <button key={p} type="button" className="ledger-side" aria-haspopup="dialog" onClick={() => {
                setShown(p);
                setWho(p);
              }}>
              <span className="ledger-who">
                <PersonMark owner={p} size={24} />
                <b>{nameOf(s, p)}</b>
                <Icon icon={ChevronRight} />
              </span>
              <Money className="ledger-fig" value={day.total} />
              <span className="ledger-foot">
                {latest ? (
                  <span className="ledger-last">
                    <span className="ledger-glyph" style={{ color: spendingVisual(data, latest).ink }}>
                      <CatGlyph icon={spendingVisual(data, latest).icon} />
                    </span>
                    <span>{latest.memo || cat || bucketOf(s, latest.owner)}</span>
                  </span>
                ) : (
                  <span className="ledger-last">기록 없음</span>
                )}
                <span className="ledger-count">{day.items.length}건</span>
              </span>
            </button>
          );
        })}
      </div>
      <Sheet open={who !== null} onOpenChange={(v) => !v && setWho(null)} title={`${nameOf(s, shown)} · 오늘 쓴 돈`}>
        {days[shown].items.length === 0 ? (
          <EmptyState title="오늘 기록이 아직 없어요" body="오늘 결제한 지출을 적으면 여기에 모여요." />
        ) : (
          <div className="rows">
            {days[shown].items.map((r) => (
              <SpendRow key={r.id} r={r} />
            ))}
          </div>
        )}
      </Sheet>
    </section>
  );
}
