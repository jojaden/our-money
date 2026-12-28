"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Group, Person } from "@/lib/types";
import { GROUP_LABEL } from "@/lib/types";
import { blankMonth, useData } from "@/lib/store";
import { accountMap, flowsOf, inflowsOf, itemsOf, lanes, monthRow, nameOf, other, paydayDate, repaysOf, sum } from "@/lib/calc";
import { num, ro, monthDay } from "@/lib/format";
import { Money } from "@/components/ui";
import { useTasks } from "@/components/tasks";
import { afterSheet } from "@/components/ds/Layer";
import { Sheet } from "@/components/ds/Sheet";
import { Button } from "@/components/ds/Button";
import { Block, Pair } from "./parts";
import { usePlanPane } from "./pane";

const GROUPS: Group[] = ["fixed", "living", "allowance", "saving"];

/** 한 사람의 월급날 — 들어온 돈, 플랜대로 옮길 돈(체크와 같은 할 일), 남는 돈. 아래에는 월급이 종류별로 어떻게 나뉘는지 */
export function PaydaySheet({ person, onClose, onSalary, onFill, onRest }: { person: Person | null; onClose: () => void; onSalary: () => void; onFill?: (p: Person) => void; onRest?: (p: Person) => void }) {
  const { data, month } = useData();
  const pane = usePlanPane();
  const router = useRouter();
  const { paydays } = useTasks(month);
  // 닫히는 동안에도 내용이 남게
  const [shown, setShown] = useState<Person>(person ?? "a");
  if (person && person !== shown) setShown(person);
  const p = shown;
  const s = data.settings;
  const items = itemsOf(data, month);
  const lane = lanes(s, monthRow(data, month) ?? blankMonth(data, month), items, flowsOf(data, month)).find((l) => l.person === p)!;
  const acc = accountMap(data.accounts);
  const tasks = (paydays.find((g) => g.person === p)?.transfers ?? []).filter((t) => t.amount > 0);
  // 저축에서 꺼내는 이동은 월급통장으로 들어오는 돈이라 옮길 돈에 더하지 않는다
  const out = sum(tasks.filter((t) => !t.key.includes(":w:")), (t) => t.amount);
  const covered = sum(items.filter((i) => i.payer === p && !i.pair_id && i.funded_by === other(p)), (i) => i.amount);
  const back = sum(repaysOf(data, month).filter((r) => r.to === p && r.item.month === month), (r) => r.amount);
  const given = lane.receive + covered + back;
  // 월급통장에서 바로 나가는 항목 (옮기지 않는다)
  const direct = lane.income + lane.inflow + given - out - lane.left;
  const name = nameOf(s, p);
  const extra = { name: nameOf(s, other(p)) };

  return (
    <Sheet
      {...pane}
      open={person !== null}
      onOpenChange={(v) => !v && onClose()}
      page
      className="planpage"
      title={`${name} 월급날`}
      footer={
        lane.left < 0 && onFill ? (
          <Button
            size="lg"
            block
            onClick={() => {
              afterSheet(() => onFill(p));
              onClose();
            }}
          >
            부족한 돈 채우기
          </Button>
        ) : tasks.length > 0 ? (
          <Button
            size="lg"
            block
            variant="tinted"
            onClick={() => {
              afterSheet(() => router.push(`/check/?who=${p}`));
              onClose();
            }}
          >
            체크에서 보기
          </Button>
        ) : undefined
      }
    >
      <Block>
        <Pair
          label={`${monthDay(paydayDate(month, s, p))} 월급`}
          onClick={() => {
            afterSheet(onSalary);
            onClose();
          }}
        >
          <Money value={lane.income} />
        </Pair>
        {inflowsOf(data, month)
          .filter((f) => f.person === p)
          .map((f) => (
            <Pair key={f.id} label={f.kind === "withdraw" ? `${f.name || "모아 둔 돈"}에서 꺼낸 돈` : f.name || "더 들어온 돈"}>
              <Money value={f.amount} />
            </Pair>
          ))}
        {given > 0 && (
          <Pair label={`${extra.name}에게 받는 돈`}>
            <Money value={given} />
          </Pair>
        )}
      </Block>
      {tasks.length > 0 ? (
        <section className="pl-block">
          <h3>플랜대로 옮길 돈</h3>
          <ol className="pl-group pl-flow">
            {tasks.map((t) => (
              <li key={t.key}>
                <div>
                  <span className="s">
                    {t.early ? "미리 옮기기 · " : ""}
                    {t.transfer && t.transfer.parts.length <= 3 && t.transfer.parts.length > 1 ? t.transfer.parts.map((x) => `${x.item.name} ${num(x.amount)}`).join(" · ") : t.sub}
                  </span>
                  <span className="t">{t.route?.to ? ro(acc.get(t.route.to)?.name ?? "삭제된 계좌") : "보낼 통장을 정해 주세요"}</span>
                </div>
                <Money value={t.amount} />
              </li>
            ))}
          </ol>
          <p className="pl-note">체크에 할 일 {tasks.length}건으로 들어가요.</p>
        </section>
      ) : (
        <p className="pl-note">아직 옮길 돈이 없어요. 항목마다 나가는 통장을 정하면 여기에 모여요.</p>
      )}
      <Block>
        <Pair label="옮길 돈">
          <Money value={out} />
        </Pair>
        {direct > 0 && (
          <Pair label="월급통장에서 바로 나갈 돈">
            <Money value={direct} />
          </Pair>
        )}
        <Pair label={lane.left < 0 ? "부족한 돈" : "남는 돈"} strong>
          <Money value={Math.abs(lane.left)} className={lane.left < 0 ? "neg" : ""} />
        </Pair>
        {lane.left > 0 && onRest && (
          <Pair
            label="남는 돈 둘 곳 정하기"
            onClick={() => {
              afterSheet(() => onRest(p));
              onClose();
            }}
          >
            {""}
          </Pair>
        )}
      </Block>
      <Block title="월급이 나뉘는 곳">
        {GROUPS.filter((g) => lane.byGroup[g] > 0).map((g) => (
          <Pair
            key={g}
            label={
              <>
                {GROUP_LABEL[g]} {lane.income > 0 && <small>{Math.round((lane.byGroup[g] / lane.income) * 100)}%</small>}
              </>
            }
          >
            <Money value={lane.byGroup[g]} />
          </Pair>
        ))}
        {lane.repay > 0 && (
          <Pair label={`${extra.name}에게 갚기`}>
            <Money value={lane.repay} />
          </Pair>
        )}
        {lane.allocated === 0 && <Pair label="아직 넣은 항목이 없어요">{""}</Pair>}
      </Block>
    </Sheet>
  );
}
