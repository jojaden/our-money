"use client";

import { useState } from "react";
import type { MonthInflow, MonthItem, Person } from "@/lib/types";
import { useData } from "@/lib/store";
import { deleteOp, upsertOp } from "@/lib/repo";
import { lanes, flowsOf, itemsOf, monthRow, nameOf, other, paydayDate, salaryAccount } from "@/lib/calc";
import { draftOf, driftsOf, fillChoices, fillRows, flowRows, leftOf, pocketsOf, suggestedCover, type Fill } from "@/lib/plan";
import { iga, monthLabel, num, ro } from "@/lib/format";
import { Money } from "@/components/ui";
import { MAX_AMOUNT } from "@/components/ds/logic";
import { Sheet } from "@/components/ds/Sheet";
import { Button } from "@/components/ds/Button";
import { Checkbox } from "@/components/ds/Checkbox";
import { AmountInput } from "@/components/ds/AmountInput";
import { Label } from "@/components/ds/Label";
import { newId } from "@/components/ItemSheet";
import { Block, Flow, Left, Pair } from "./parts";
import { usePlanPane } from "./pane";

type Way = "cover" | "rest" | "withdraw" | "allowance" | null;
const NONE: Fill = { cover: [], rest: [], allowance: {}, withdraw: null };

/** 월급이 모자란 사람의 돈을 이번 달만 채운다. 고르는 대로 더 채울 돈과 두 사람의 남는 돈을 다시 센다 */
export function FillSheet({ person, onClose }: { person: Person | null; onClose: () => void }) {
  const { data, month, today, batch, toast } = useData();
  const pane = usePlanPane();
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
  const next = draftOf(data, { items: rows, inflows: fill.withdraw?.amount ? [fill.withdraw] : [] });
  const [now, left] = [leftOf(data, month), leftOf(next, month)];
  const short = Math.max(0, -now[p]);
  // 비율이 월급·남는 돈을 따르면 고른 금액과 실제로 느는 돈이 다를 수 있어, 남는 돈의 차이로 센다
  const filled = left[p] - now[p];
  const more = Math.max(0, -left[p]);
  const sumOf = (list: MonthItem[], ids: string[]) => list.filter((i) => ids.includes(i.id)).reduce((a, i) => a + i.amount, 0);
  const cut = choices.allowance.reduce((a, i) => a + i.amount - (fill.allowance[i.id] ?? i.amount), 0);
  const names = (list: MonthItem[], ids: string[]) => list.filter((i) => ids.includes(i.id)).map((i) => i.name).join(", ");
  const pockets = pocketsOf(data, p);
  const keyOf = (x: { account: { id: string }; goal: { id: string } | null }) => `${x.account.id}|${x.goal?.id ?? ""}`;
  const w = fill.withdraw;
  const pocket = w ? pockets.find((x) => x.account.id === w.account_id && (x.goal?.id ?? null) === w.plan_item_id) : undefined;
  const take = (x: (typeof pockets)[number] | undefined, amount: number) => {
    const row: MonthInflow | null = x ? { id: w?.id ?? newId("in"), month, person: p, kind: "withdraw", amount, name: (x.goal?.name ?? x.account.name).slice(0, 40), account_id: x.account.id, plan_item_id: x.goal?.id ?? null } : null;
    setFill((f) => ({ ...f, withdraw: row }));
  };
  const flip = (key: "cover" | "rest", id: string) => setFill((f) => ({ ...f, [key]: f[key].includes(id) ? f[key].filter((x) => x !== id) : [...f[key], id] }));
  const taken = w?.amount ? w : null;
  const picked = rows.length > 0 || taken !== null;
  const sent = picked ? driftsOf(data, next, month, today) : [];

  const save = async () => {
    if (!picked) {
      setTried(true);
      return;
    }
    onClose();
    if (!(await batch([...(rows.length ? [upsertOp("month_items", rows)] : []), ...(taken ? [upsertOp("month_inflows", [taken])] : [])]))) return;
    toast(`${monthLabel(month)}만 채웠어요 · 다음 달에는 원래대로 돌아가요`, () => {
      const ids = new Set(rows.map((r) => r.id));
      const before = data.month_items.filter((i) => ids.has(i.id));
      void batch([...(before.length ? [upsertOp("month_items", before)] : []), ...(taken ? [deleteOp("month_inflows", [taken.id])] : [])]);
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
  const home = data.accounts.find((a) => a.id === salaryAccount(s, p))?.name;
  const given = [
    ...flowRows(next, month, new Set(fill.cover), today).filter((r) => r.from === theirPay),
    ...(taken && pocket ? [{ date: paydayDate(month, s, p), from: pocket.account.name, to: home ?? `${me} 급여통장`, amount: taken.amount }] : []),
  ];
  const onlyCover = fill.cover.length > 0 && !fill.rest.length && cut === 0 && !taken;

  return (
    <Sheet
      {...pane}
      open={open}
      onOpenChange={(v) => !v && onClose()}
      page
      keep={fill.rest.length > 0 || cut !== 0 || taken !== null}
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
        {pockets.length > 0 &&
          option(
            "withdraw",
            "모아 둔 돈에서 꺼내기",
            w && data.accounts.find((a) => a.id === w.account_id) ? `${pocket?.account.name}에서 ${ro(home ?? `${me} 급여통장`)}` : "비상금이나 저축",
            w?.amount ?? 0,
            <>
              <div className="field">
                <Label htmlFor="fill-from">어디에서</Label>
                <select
                  id="fill-from"
                  className="input"
                  value={pocket ? keyOf(pocket) : ""}
                  onChange={(e) => {
                    const x = pockets.find((y) => keyOf(y) === e.target.value);
                    // 처음 고르면 지금 모자란 만큼 채워 둔다
                    take(x, w?.amount || more);
                  }}
                >
                  <option value="">고르지 않음</option>
                  {pockets.map((x) => (
                    <option key={keyOf(x)} value={keyOf(x)}>
                      {x.goal ? `${x.account.name} · ${x.goal.name}` : x.account.name}
                    </option>
                  ))}
                </select>
              </div>
              {pocket && (
                <div className="field">
                  <Label htmlFor="fill-take">꺼낼 돈</Label>
                  <AmountInput id="fill-take" value={w!.amount || null} onChange={(v) => take(pocket, Math.min(v ?? 0, MAX_AMOUNT))} />
                  <p className="help">
                    {pocket.saved === null
                      ? "통장 잔액은 앱이 몰라요. 옮기기 전에 확인해 주세요."
                      : w!.amount > pocket.saved
                        ? `앱에 적힌 모은 돈은 ${num(pocket.saved)}원이에요. 잔액을 확인해 주세요.`
                        : `모은 돈 ${num(pocket.saved)}원에서 ${num(pocket.saved - w!.amount)}원이 남아요.`}
                  </p>
                </div>
              )}
            </>,
          )}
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
      {tried && !picked && (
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
