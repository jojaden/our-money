"use client";

import { useState } from "react";
import type { MonthItem, PlanItem } from "@/lib/types";
import { useData } from "@/lib/store";
import { upsertOp } from "@/lib/repo";
import { dateInMonth, nameOf, other } from "@/lib/calc";
import { draftOf, flowRows, fundFields, leftOf, type EarlyDue } from "@/lib/plan";
import { answer } from "@/lib/answered";
import { eun, iga, monthDay, num } from "@/lib/format";
import { Sheet } from "@/components/ds/Sheet";
import { Button } from "@/components/ds/Button";
import { RadioGroup } from "@/components/ds/RadioGroup";
import { Label } from "@/components/ds/Label";
import { Block, Flow, Left } from "./parts";
import { usePlanPane } from "./pane";

type Way = "ahead" | "partner" | "day";

/** 미리 옮겨 두기로 한 항목은 다음 달에도 묻지 않는다. 나가는 날을 바꾸면 다시 묻는다 */
export const earlyKey = (e: EarlyDue) => `early:${e.item.plan_item_id ?? e.item.id}:${e.item.due_day}:${e.person}`;

/** 월급보다 먼저 나가는 돈을 어떻게 준비할지 */
export function EarlySheet({ due, onClose }: { due: EarlyDue | null; onClose: () => void }) {
  const { data, month, today, batch, toast } = useData();
  const pane = usePlanPane();
  const s = data.settings;
  const [shown, setShown] = useState<EarlyDue | null>(due);
  const [way, setWay] = useState<Way>("ahead");
  const [day, setDay] = useState(1);
  const [wasOpen, setWasOpen] = useState(false);
  const open = due !== null;
  // 월급날 뒤로 옮길 수 있는 날들
  const daysFor = (e: EarlyDue) => Array.from({ length: 31 }, (_, i) => i + 1).filter((d) => dateInMonth(month, d, s.cycle_start) >= e.payday);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (due) {
      setShown(due);
      setWay(due.partnerPayday ? "partner" : "ahead");
      setDay(daysFor(due)[0] ?? 1);
    }
  }
  if (!shown) return null;
  const e = shown;
  const [me, partner] = [nameOf(s, e.person), nameOf(s, other(e.person))];
  const days = daysFor(e);

  // 나눠 낸 항목은 두 사람 몫의 나가는 날이 같다
  const same: MonthItem[] = e.item.pair_id ? data.month_items.filter((i) => i.month === month && i.pair_id === e.item.pair_id) : [e.item];
  const items: MonthItem[] =
    way === "partner" ? [{ ...e.item, ...fundFields(e.item, e.item.payer, other(e.person), 0) }] : way === "day" ? same.map((i) => ({ ...i, due_day: day })) : [];
  const plans: PlanItem[] = way === "day" ? data.plan_items.filter((p) => same.some((i) => i.plan_item_id === p.id)).map((p) => ({ ...p, due_day: day })) : [];
  const next = draftOf(data, { items });

  const save = async () => {
    onClose();
    if (way === "ahead") {
      answer(earlyKey(e));
      toast(`체크에 ‘미리 옮기기’로 ${monthDay(e.before)}에 들어가요`);
      return;
    }
    if (!(await batch([...(plans.length ? [upsertOp("plan_items", plans)] : []), upsertOp("month_items", items)]))) return;
    toast(way === "partner" ? `${iga(partner)} 먼저 내고 ${monthDay(e.payday)}에 돌려받아요` : `나가는 날을 매달 ${day}일로 바꿨어요`);
  };

  const option = (value: Way, title: string, sub: string) => (
    <button type="button" role="radio" aria-checked={way === value} tabIndex={way === value ? 0 : -1} className="pl-radio" onClick={() => setWay(value)}>
      <i aria-hidden />
      <span>
        {title}
        <small>{sub}</small>
      </span>
    </button>
  );

  return (
    <Sheet
      {...pane}
      open={open}
      onOpenChange={(v) => !v && onClose()}
      page
      className="planpage"
      title={e.item.name}
      footer={
        <Button size="lg" block onClick={() => void save()}>
          이렇게 하기
        </Button>
      }
    >
      <p className="pl-lead">
        {monthDay(e.due)}에 나가는데 {me} 월급은 {monthDay(e.payday)}이에요. {num(e.amount)}원을 어떻게 준비할까요?
      </p>
      <RadioGroup className="pl-group" aria-label="준비하는 방법">
        {option("ahead", `${iga(me)} 미리 옮겨 두기`, `${monthDay(e.before)} 월급에서 ${num(e.amount)}원`)}
        {e.partnerPayday && option("partner", `${iga(partner)} 먼저 내고 돌려받기`, `${monthDay(e.partnerPayday)}에 내고 ${monthDay(e.payday)}에 받아요`)}
        {days.length > 0 && option("day", "나가는 날 바꾸기", `${monthDay(e.payday)} 뒤로`)}
      </RadioGroup>
      {way === "day" && (
        <Block>
          <div className="pl-pair">
            <Label className="k" htmlFor="early-day">
              나가는 날
            </Label>
            <select id="early-day" value={day} onChange={(x) => setDay(Number(x.target.value))}>
              {days.map((d) => (
                <option key={d} value={d}>
                  매달 {d}일
                </option>
              ))}
            </select>
          </div>
        </Block>
      )}
      <Flow
        rows={flowRows(next, month, new Set(same.map((i) => i.id)), today)}
        note={
          way === "partner"
            ? "같은 달에 돌려받으니 두 사람이 남기는 돈은 그대로예요."
            : way === "day"
              ? "보험사나 은행에 정해 둔 날도 바꿔야 해요. 다음 달부터도 이 날로 들어가요."
              : e.before < today
                ? `${monthDay(e.before)}이 지났어요. 체크에는 지금 옮길 돈으로 보여요.`
                : `${eun(monthDay(e.before))} 지난 월급날이에요.`
        }
      />
      {way === "partner" && <Left data={data} left={leftOf(next, month)} />}
    </Sheet>
  );
}
