"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, CircleAlert, CreditCard, TrendingDown, TrendingUp } from "lucide-react";
import { allowanceStatus, cardBills, livingStatus, nameOf, sum, type CardBill, type LivingStatus } from "@/lib/calc";
import { PAY_KIND_LABEL, type Data } from "@/lib/types";
import { monthLabel, num, shortDate } from "@/lib/format";
import { balanceNote, billNote } from "@/lib/home";
import { useData } from "@/lib/store";
import { billSplit } from "@/lib/wedding";
import { Icon } from "./ds/Icon";
import { Progress, drawMeter, useTween } from "./ds/Progress";
import { Sheet } from "./ds/Sheet";
import { afterSheet } from "./ds/Layer";
import { Button } from "./ds/Button";
import { ListRow } from "./ds/ListRow";
import { PersonMark } from "./ds/PersonMark";
import { MiniCard } from "./pass";
import { Money } from "./ui";

const KINDS = ["card", "cash", "transfer"] as const;
export type BudgetBucket = "living" | "allowance";

function periodText({ period }: LivingStatus) {
  return `${shortDate(period.start)} – ${shortDate(period.last)}`;
}

function todayMile({ pace, budget }: LivingStatus) {
  return pace !== null && budget ? pace / budget : null;
}

function usage({ budget, spent }: LivingStatus) {
  return budget ? `예산의 ${Math.round(spent / budget * 100)}% 사용` : "예산 미설정";
}

function Balance({ status }: { status: LivingStatus }) {
  const { spent, budget, left } = status;
  const fill = useRef<HTMLElement>(null);
  const fig = useRef<HTMLSpanElement>(null);
  useTween("budget-living", [spent, budget], [0, budget], ([v, b]) => {
    drawMeter(fill.current, b > 0 ? v / b : v > 0 ? 1 : 0);
    const text = num(Math.abs(b - v));
    if (fig.current && fig.current.textContent !== text) {
      fig.current.replaceChildren(...text.split(",").flatMap((g, i) => i ? [",", document.createElement("wbr"), g] : [g]));
    }
  });
  return (
    <>
      <span className="sr-only">{num(Math.abs(left))}원</span>
      <span className={left < 0 ? "money excess" : "money"} aria-hidden="true">
        <span ref={fig} /><span className="unit">원</span>
      </span>
      <Progress fillRef={fill} over={left < 0} mile={todayMile(status)} mileText="오늘" />
    </>
  );
}

export function BudgetCard({ bucket }: { bucket: BudgetBucket }) {
  const { data, month, today, me } = useData();
  const [open, setOpen] = useState(false);
  const living = bucket === "living";
  const s = living ? livingStatus(data, month, today) : allowanceStatus(data, month, me, today);
  const empty = !s.budget && !s.spent && !s.reserved;
  const note = balanceNote(s);
  return (
    <>
      {living ? (
        <button className="home-balance" type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          <span className="balance-label">{empty ? "공동 생활비" : s.left < 0 ? "공동 생활비 초과" : "남은 공동 생활비"} <Icon icon={ChevronRight} size={16} /></span>
          {empty ? <strong>생활비 예산 정하기</strong> : <Balance status={s} />}
          <span className="home-pair"><span>{usage(s)}</span><span>{periodText(s)}</span></span>
          {note && <span className={note.warn ? "home-answer warn" : "home-answer"}>{note.before}{note.amount && <b>{note.amount}</b>}{note.after}</span>}
        </button>
      ) : (
        <div className="rows">
          <ListRow className="home-mine" onClick={() => setOpen(true)} aria-haspopup="dialog" lead={<PersonMark owner={me} size={24} />}
            trail={
              <div className="r">
                {empty ? "용돈 추가" : s.left < 0 ? <span className="excess"><Money value={-s.left} /> 넘었어요</span> : <span><Money value={s.left} /> 남음</span>}{" "}
                <Icon icon={ChevronRight} size={16} />
              </div>
            }>
            <div className="t">내 용돈</div>
          </ListRow>
        </div>
      )}
      <BudgetSheet status={s} bucket={bucket} month={month} open={open} onOpenChange={setOpen} />
    </>
  );
}

export function BudgetSheet({ bucket, month, open, onOpenChange, status: s }: {
  status: LivingStatus;
  bucket: BudgetBucket; month: string; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const { data, me, setLinkedMonth } = useData();
  const router = useRouter();
  const living = bucket === "living";
  const empty = !s.budget && !s.spent && !s.reserved;
  const go = () => {
    afterSheet(() => {
      const href = living && !empty ? "/ledger/" : "/plan/";
      setLinkedMonth(month, href);
      router.push(href);
    });
    onOpenChange(false);
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange} keep={false} title={living ? "공동 생활비" : `${nameOf(data.settings, me)} 용돈`}
      footer={<Button block onClick={go}>{empty ? "플랜에서 예산 정하기" : living ? "가계부로 이동" : "플랜에서 용돈 확인"}</Button>}>
      <div className="budget">
        <p className="home-note">{periodText(s)}{s.pace !== null && ` · 오늘 포함 ${s.daysLeft}일`}{s.own && " · 개인 기간"}</p>
        {empty ? <p className="empty">플랜에 {living ? "생활비" : "용돈"} 항목을 추가해 주세요.</p> : (
          <>
            <div className="home-pair main-amount">{s.left < 0 ? "예산 초과" : "남은 돈"}<Money value={Math.abs(s.left)} /></div>
            <Progress value={s.budget ? s.spent / s.budget : s.spent ? 1 : 0} over={s.left < 0} mile={todayMile(s)} />
            <div className="home-pair"><span>{usage(s)}</span>{s.pace !== null && s.budget > 0 && <span>오늘 기준 {Math.round(s.pace / s.budget * 100)}%</span>}</div>
            <div className="home-pair stat">예산<Money value={s.budget} /></div>
            <div className="home-pair stat">쓴 돈<Money value={s.spent} /></div>
            <PacePill status={s} />
            {s.reserved > 0 && (
              <>
                <div className="home-pair stat">일정에 남겨 둔 돈<Money value={s.reserved} /></div>
                <div className="home-pair stat">일상에 쓸 수 있는 돈<Money value={s.available} /></div>
              </>
            )}
            {s.pace !== null && <div className="home-pair stat">하루에 쓸 수 있는 돈<Money value={s.perDay ?? 0} /></div>}
            <Kinds byKind={s.byKind} />
          </>
        )}
      </div>
    </Sheet>
  );
}

/** 이번 달이나 다음에 결제할 카드값이 있는 카드 */
export function openBills(data: Data, month: string): CardBill[] {
  return cardBills(data, month).filter((b) => b.dueAmount > 0 || b.usingAmount > 0);
}

export function CardBillsRow({ bills }: { bills: CardBill[] }) {
  const { month, today } = useData();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const note = billNote(bills, month, today);
  const due = sum(bills, (b) => b.dueAmount);
  if (!note) return null;
  const split = billSplit(note.amount, note.wedding);
  const go = (href: string) => {
    afterSheet(() => router.push(href));
    setOpen(false);
  };
  return (
    <div className="rows home-bills">
      <ListRow onClick={() => setOpen(true)} aria-haspopup="dialog" lead={<span className="home-icon bill"><Icon icon={CreditCard} /></span>}
        trail={<div className="r"><Money value={note.amount} /> <Icon icon={ChevronRight} size={16} /></div>}>
        <div>
          <div className="t">{note.title}</div>
          <div className={note.soon ? "s wrap soon" : "s wrap"}>{note.sub}</div>
          {split && <div className="s wrap">{split}</div>}
        </div>
      </ListRow>
      <Sheet open={open} onOpenChange={setOpen} title="카드값" keep={false} footer={
        <>
          <Button variant="tinted" onClick={() => go("/settings/?s=wallet")}>지갑으로</Button>
          <Button onClick={() => go("/check/")}>체크에서 준비 확인</Button>
        </>
      }>
        <div className="home-pair main-amount">{monthLabel(month)} 결제분<Money value={due} /></div>
        {open && bills.map((b) => (
          <div className="rows home-bill" key={b.card.id}>
            <ListRow lead={<MiniCard account={b.card} />} trail={<div className="r"><Money value={b.dueAmount} /></div>}>
              <div>
                <div className="t">{b.card.name}</div>
                <div className="s wrap">{!b.dueDate ? "결제일 미지정" : b.dueAmount ? `${shortDate(b.dueDate)} 결제` : "이달 결제분 없음"}</div>
                {b.dueWedding > 0 && <div className="s wrap">{billSplit(b.dueAmount, b.dueWedding)}</div>}
              </div>
            </ListRow>
            <p className="home-note">{b.usage ? `${shortDate(b.usage.start)}~${shortDate(b.usage.last)} 사용분` : b.billing?.name}</p>
            <div className="home-pair stat">{b.usage ? "다음 결제" : "쓰는 중"}<Money value={b.usingAmount} /></div>
            {b.usingWedding > 0 && <p className="home-note">{billSplit(b.usingAmount, b.usingWedding)}</p>}
          </div>
        ))}
      </Sheet>
    </div>
  );
}

/** 합이 100이 되게 반올림 (나머지가 큰 쪽부터 1씩) */
function shares(values: number[]): number[] {
  const total = values.reduce((a, b) => a + b, 0);
  const raw = values.map((v) => (v / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  for (const i of values.map((_, i) => i).sort((a, b) => raw[b] - out[b] - (raw[a] - out[a]))) if (left-- > 0) out[i]++;
  return out;
}

/**
 * 결제수단 나눔 — 한 줄에 점 · 이름 · % 만 ("● 카드 88%  ● 현금 12%"). 바로 위 예산 막대와 겹쳐 보이지 않게 막대는 그리지 않고,
 * 금액은 위 "…중 …썼어요"에 이미 있어서 비중만 말한다. 0원인 수단은 빼고, 순서와 점 색은 카드·현금·계좌이체로 고정한다.
 */
function Kinds({ byKind }: { byKind: LivingStatus["byKind"] }) {
  const parts = KINDS.filter((k) => byKind[k] > 0);
  if (parts.length === 0) return null;
  const pct = shares(parts.map((k) => byKind[k]));
  return (
    <p className="kinds">
      <span className="sr-only">결제수단별: </span>
      {parts.map((k, i) => (
        <span key={k} className={`k-${k}`}>
          <i aria-hidden="true" />
          {PAY_KIND_LABEL[k]} <b>{pct[i] > 0 ? `${pct[i]}%` : "1% 미만"}</b>
        </span>
      ))}
    </p>
  );
}

/** 속도 알약 — 예상보다 덜 씀 / 더 씀 / 예산 초과. 꾸짖지 않고 사실만 말한다 */
function PacePill({ status }: { status: LivingStatus }) {
  if (status.budget > 0 && status.left < 0) {
    return (
      <p className="pace-pill bad">
        <Icon icon={CircleAlert} />
        예산을 {num(-status.left)}원 넘었어요
      </p>
    );
  }
  if (!status.budget || status.pace === null || status.pace === status.spent) return null;
  const diff = status.spent - status.pace;
  return (
    <p className={`pace-pill ${diff > 0 ? "warn" : "good"}`}>
      {diff > 0 ? <Icon icon={TrendingUp} /> : <Icon icon={TrendingDown} />}
      예상보다 {num(Math.abs(diff))}원 {diff > 0 ? "더" : "덜"} 썼어요
    </p>
  );
}

/** 할 일 진행 — 예산 막대와 같은 가로 막대 (숫자 "9 / 20 완료"는 쓰는 쪽이 더 크게 둔다) */
export function TaskMeter({ done, total }: { done: number; total: number }) {
  const fill = useRef<HTMLElement>(null);
  const max = Math.max(1, total);
  useTween("tasks", [done, max], [0, max], ([v, m]) => drawMeter(fill.current, v / m));
  return <Progress fillRef={fill} thin progress={total ? done / total : 0} label={`${total}건 중 ${done}건 완료`} />;
}
