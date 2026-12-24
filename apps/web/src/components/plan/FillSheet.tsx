"use client";

import { useState } from "react";
import type { MonthItem, Person } from "@/lib/types";
import { useData } from "@/lib/store";
import { upsertOp } from "@/lib/repo";
import { lanes, flowsOf, itemsOf, monthRow, nameOf, other, salaryAccount } from "@/lib/calc";
import { draftOf, driftsOf, fillChoices, fillRows, flowRows, leftOf, suggestedCover, type Fill } from "@/lib/plan";
import { iga, monthLabel, num } from "@/lib/format";
import { Money } from "@/components/ui";
import { Sheet } from "@/components/ds/Sheet";
import { Button } from "@/components/ds/Button";
import { Checkbox } from "@/components/ds/Checkbox";
import { AmountInput } from "@/components/ds/AmountInput";
import { Label } from "@/components/ds/Label";
import { Block, Flow, Left, Pair } from "./parts";

type Way = "cover" | "rest" | "allowance" | null;
const NONE: Fill = { cover: [], rest: [], allowance: {}, withdraw: null };

/** 월급이 모자란 사람의 돈을 이번 달만 채운다. 고르는 대로 더 채울 돈과 두 사람의 남는 돈을 다시 센다 */
export function FillSheet({ person, onClose }: { person: Person | null; onClose: () => void }) {
  const { data, month, today, batch, toast } = useData();
  const s = data.settings;
  const [shown, setShown] = useState<Person>(person ?? "a");
  const [fill, setFill] = useState<Fill>(NONE);
  const [way, setWay] = useState<Way>(null);
  const [tried, setTried] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  const open = person !== null;
  if (open !== wasOpen) {
    setWasOpen(open);
    if (person) {
      setShown(person);
      setFill({ ...NONE, cover: suggestedCover(data, month, person) });
      setWay("cover");
      setTried(false);
    }
  }
  const p = shown;
  const o = other(p);
  const [me, partner] = [nameOf(s, p), nameOf(s, o)];
  const lane = lanes(s, monthRow(data, month), itemsOf(data, month), flowsOf(data, month)).find((l) => l.person === p)!;
  const choices = fillChoices(data, month, p);
  const rows = fillRows(data, month, p, fill);
  const next = draftOf(data, { items: rows });
  const [now, left] = [leftOf(data, month), leftOf(next, month)];
  const short = Math.max(0, -now[p]);
  // 비율이 월급·남는 돈을 따르면 고른 금액과 실제로 느는 돈이 다를 수 있어, 남는 돈의 차이로 센다
  const filled = left[p] - now[p];
  const more = Math.max(0, -left[p]);
  const sumOf = (list: MonthItem[], ids: string[]) => list.filter((i) => ids.includes(i.id)).reduce((a, i) => a + i.amount, 0);
  const cut = choices.allowance.reduce((a, i) => a + i.amount - (fill.allowance[i.id] ?? i.amount), 0);
  const names = (list: MonthItem[], ids: string[]) => list.filter((i) => ids.includes(i.id)).map((i) => i.name).join(", ");
  const flip = (key: "cover" | "rest", id: string) => setFill((f) => ({ ...f, [key]: f[key].includes(id) ? f[key].filter((x) => x !== id) : [...f[key], id] }));
  const sent = rows.length ? driftsOf(data, next, month, today) : [];

  const save = async () => {
    if (!rows.length) {
      setTried(true);
      return;
    }
    onClose();
    if (!(await batch([upsertOp("month_items", rows)]))) return;
    toast(`${monthLabel(month)}만 채웠어요 · 다음 달에는 원래대로 돌아가요`, () => {
      const ids = new Set(rows.map((r) => r.id));
      const before = data.month_items.filter((i) => ids.has(i.id));
      void batch([upsertOp("month_items", before)]);
    });
  };

  const list = (key: "cover" | "rest", items: MonthItem[]) => (
    <ul className="pl-picks">
      {items.map((i) => (
        <li key={i.id}>
          <Checkbox on={fill[key].includes(i.id)} onToggle={() => flip(key, i.id)} label={`${i.name} ${num(i.amount)}원`} />
          <span className="t">
            {i.name}
            {i.due_day && <small>{i.due_day}일</small>}
          </span>
          <Money value={i.amount} />
        </li>
      ))}
    </ul>
  );
  const option = (key: Exclude<Way, null>, label: string, sub: string, value: number, body: React.ReactNode) => (
    <div className="pl-fold">
      <Pair
        label={
          <span className="pl-way">
            {label}
            <small>{sub}</small>
          </span>
        }
        onClick={() => setWay((w) => (w === key ? null : key))}
        open={way === key}
      >
        {value > 0 && <Money value={value} />}
      </Pair>
      {way === key && <div className="pl-open">{body}</div>}
    </div>
  );
  // 상대 월급통장에서 건너오는 돈만 — 그 뒤 나가는 길은 원래와 같다
  const theirPay = data.accounts.find((a) => a.id === salaryAccount(s, o))?.name;
  const given = flowRows(next, month, new Set(fill.cover), today).filter((r) => r.from === theirPay);
  const onlyCover = fill.cover.length > 0 && !fill.rest.length && cut === 0;

  return (
    <Sheet
      open={open}
      onOpenChange={(v) => !v && onClose()}
      page
      keep={fill.rest.length > 0 || cut !== 0}
      className="planpage"
      title={`${me} 월급 채우기`}
      footer={
        <Button size="lg" block onClick={() => void save()}>
          {onlyCover ? `${iga(partner)} ${num(sumOf(choices.cover, fill.cover))}원 내기` : "이렇게 채우기"}
        </Button>
      }
    >
      <p className="pl-lead">
        {num(short)}원이 부족해요. {me} 이번 달 월급은 {num(lane.income)}원이에요.
      </p>
      <Block title="채울 방법">
        {choices.cover.length > 0 && option("cover", `${iga(partner)} 내기`, names(choices.cover, fill.cover) || `${me} 돈 중에 골라요`, sumOf(choices.cover, fill.cover), list("cover", choices.cover))}
        {choices.rest.length > 0 && option("rest", "이번 달 저축 쉬기", names(choices.rest, fill.rest) || choices.rest.map((i) => i.name).join(", "), sumOf(choices.rest, fill.rest), list("rest", choices.rest))}
        {choices.allowance.length > 0 &&
          option(
            "allowance",
            "용돈 줄이기",
            choices.allowance.map((i) => `${i.name} ${num(i.amount)}원`).join(", "),
            cut,
            choices.allowance.map((i) => (
              <div className="field" key={i.id}>
                <Label htmlFor={`fill-${i.id}`}>이번 달 {i.name}</Label>
                <AmountInput
                  id={`fill-${i.id}`}
                  value={fill.allowance[i.id] ?? i.amount}
                  // 줄이는 칸이라 지금 용돈보다 크게는 적히지 않는다
                  onChange={(v) => setFill((f) => ({ ...f, allowance: { ...f.allowance, [i.id]: Math.min(v ?? 0, i.amount) } }))}
                />
              </div>
            )),
          )}
      </Block>
      {tried && !rows.length && (
        <p className="pl-note warn" role="alert">
          채울 방법을 하나 골라 주세요.
        </p>
      )}
      <Block>
        <Pair label="채운 돈">
          <Money value={filled} />
        </Pair>
        <Pair label="더 채울 돈" strong>
          <Money value={more} className={more > 0 ? "neg" : ""} />
        </Pair>
      </Block>
      <Flow rows={given} />
      {sent.map((x, n) => (
        <p className="pl-note warn" key={n}>
          {iga(nameOf(s, x.person))} 이미 {num(x.sent)}원을 보냈어요. 저장하면 {num(Math.abs(x.now - x.sent))}원을 {x.now > x.sent ? "더 보내야" : "덜 보내도"} 해요.
        </p>
      ))}
      <Left data={data} left={left} title="채우고 남는 돈" note={now[o] > 0 ? `${iga(partner)} 낼 수 있는 돈은 ${num(now[o])}원까지예요. 다음 달에는 원래대로 돌아가요.` : "다음 달에는 원래대로 돌아가요."} />
      {left[o] < 0 && (
        <p className="pl-note warn" role="alert">
          이대로면 {partner} 월급이 {num(-left[o])}원 부족해져요.
        </p>
      )}
    </Sheet>
  );
}
