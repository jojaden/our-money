"use client";

import { useShownMonth } from "@/lib/shownMonth";
import { useData } from "@/lib/store";
import { itemsOf, latestMonthBefore, monthRow, periodOf, periodProgress, salaryAccount, startItems } from "@/lib/calc";
import { useState } from "react";
import { monthLabel, parseYmd } from "@/lib/format";
import { Switch } from "./ds/Switch";
import Link from "next/link";
import { PrimaryIcon, usePrimary } from "./Shell";
import { Button } from "./ds/Button";
import { Card } from "./ds/Card";
import { buttonClasses } from "./ds/logic";

function rangeText(month: string, cycle: number) {
  const p = periodOf(month, cycle);
  const s = parseYmd(p.start);
  const e = parseYmd(p.last);
  return `${s.getMonth() + 1}월 ${s.getDate()}일 – ${e.getMonth() + 1}월 ${e.getDate()}일`;
}

/**
 * 페이지 머리 — 기간 줄과 결론. 달 이름("11월")·달 고르기·"이번 달로"는 위쪽 막대 왼쪽에 있다(Shell TopBar).
 * 화면 이름은 읽는 제목(h1)에만 둔다. 달을 넘겨도 이 머리는 제자리에 있고 아래 내용만 움직인다(monthMotion).
 * sub="" 이면 기간 줄을 뺀다 (달력: 1일~말일은 달력이 보여 준다).
 */
export function MonthHeader({ name, sub, back, children }: { /** 탭 이름 (홈은 없음) */ name?: string; /** 기간 줄 대신 */ sub?: string; /** 상세 화면의 "‹ 가계부" 돌아가기 (기간 줄 위) */ back?: React.ReactNode; children?: React.ReactNode }) {
  const { data, today } = useData();
  const { month } = useShownMonth();
  const prog = periodProgress(month, data.settings.cycle_start, today);
  const tail = prog.state === "current" ? ` · ${prog.daysLeft}일 남음` : prog.state === "past" ? " · 지난 달" : " · 다가오는 달";
  const label = monthLabel(month);
  return (
    // data-month-head: 이 화면은 좌우로 밀어 달을 넘긴다 (Shell PageMotion)
    <header className="page-head" data-month-head="">
      <div style={{ minWidth: 0 }}>
        {back}
        {/* 화면에는 위쪽 막대의 달만 보이고, 읽는 제목에는 달과 화면 이름을 함께 둔다 */}
        <h1 className="sr-only">{name ? `${label} ${name}` : label}</h1>
        {sub !== "" && (
          <p className="sub">
            {sub ?? rangeText(month, data.settings.cycle_start)}
            {sub ? "" : tail}
            {monthRow(data, month)?.closed_at ? " · 마감" : ""}
          </p>
        )}
        {children}
      </div>
      <HeadAction />
    </header>
  );
}

/** 데스크톱에서만 보이는 머리줄 버튼 — 그 화면의 주된 일 (폰은 아래 원형 버튼). 없는 화면은 비운다 */
export function HeadAction() {
  const p = usePrimary();
  if (!p) return null;
  return (
    // 글에 "추가"가 이미 있으면(일정 추가) + 그림을 겹쳐 두지 않는다
    <Button className="head-action" onClick={() => p.run()}>
      {p.icon === "spending" && <PrimaryIcon icon={p.icon} />} {p.label}
    </Button>
  );
}

/**
 * 아직 시작하지 않은 달. 지난 플랜(없으면 반복 항목)을 한 번에 가져오는 버튼 하나만 둔다.
 * 플랜 화면(inPlan)은 이 카드 아래에 빈 플랜을 그대로 보여서 하나씩 추가할 수 있고,
 * 홈·체크는 플랜으로 가는 길을 함께 보여 준다. 항목·월급을 처음 저장하면 그 달이 시작된다.
 */
export function FirstRun({ inPlan = false }: { inPlan?: boolean }) {
  const { data, me, month, startMonthResult, toast } = useData();
  const from = latestMonthBefore(data, month);
  const [oneOffs, setOneOffs] = useState(false);
  const activeCount = data.plan_items.filter((p) => p.active).length;
  const carried = from ? startItems(data, from, month, { oneOffs }) : [];
  const oneOffCount = from ? itemsOf(data, from).filter((i) => !i.plan_item_id).length : 0;
  const label = monthLabel(month);

  const source = from ? `${monthLabel(from)} 플랜` : activeCount > 0 ? `반복 항목 ${activeCount}개` : null;
  const banks = data.accounts.filter((a) => a.kind === "bank" && !a.archived);
  const ownSalary = salaryAccount(data.settings, me);
  const hasSalary = banks.some((a) => a.id === ownSalary);
  const missingSalary = !source && !hasSalary;
  const hasOwnBank = banks.some((a) => a.owner === me);
  const setup = hasOwnBank
    ? { href: `/settings/?s=people#a-${me}`, label: "내 월급통장 정하기", lead: "월급이 들어오는 통장을 고르면 이체할 때 어느 통장에서 보낼지 알려 줘요." }
    : { href: "/settings/?s=wallet#add-pass", label: "지갑에서 통장 추가하기", lead: "월급이 들어오는 내 통장을 지갑에 추가하고 월급통장으로 정해 주세요." };
  const lead = from
    ? `${monthLabel(from)} 플랜을 가져오면 항목 ${carried.length}개와 월급이 이어져요. ${monthLabel(from)}에만 바꾼 것은 원래대로 돌아가고, 체크는 새로 시작해요.`
    : activeCount > 0
      ? `플랜에서 "다음 달부터도 적용"으로 저장한 반복 항목 ${activeCount}개를 가져올 수 있어요.`
      : missingSalary ? setup.lead : "플랜에 월세·보험·생활비·용돈·적금 항목을 추가하면 매달 이체 목록이 만들어져요.";

  return (
    <Card as="section" className={`firstrun ${inPlan ? "inplan" : ""}`}>
      <h2>{label} 플랜이 비어 있어요</h2>
      <p>
        {lead}
        {inPlan && source ? " 가져오지 않고 아래에서 하나씩 추가해도 돼요." : ""}
      </p>
      {from && oneOffCount > 0 && (
        <div className="switchrow" style={{ marginTop: 14 }}>
          <div>
            <div className="t">‘이번 달만’ 항목도 가져오기</div>
            <div className="s">{monthLabel(from)}에만 넣었던 항목 {oneOffCount}개</div>
          </div>
          <Switch on={oneOffs} onChange={setOneOffs} label="이번 달만 항목도 가져오기" />
        </div>
      )}
      <div className="firstrun-actions">
        {missingSalary && (
          <Link className={buttonClasses({})} href={setup.href}>
            {setup.label}
          </Link>
        )}
        {source && (
          <Button
            onActionError={() => toast("플랜을 가져오지 못했어요. 다시 가져오기를 눌러 주세요", undefined, { error: true, key: "import-failed" })}
            onClick={async () => {
              if (await startMonthResult(month, { from, oneOffs }) !== "saved") return;
              toast(from ? `${monthLabel(from)} 플랜을 가져왔어요` : `반복 항목 ${activeCount}개를 가져왔어요`);
            }}
          >
            {source} 가져오기
          </Button>
        )}
        {!inPlan && (
          <Link className={buttonClasses({ variant: "tinted" })} href="/plan">
            플랜에서 하나씩 만들기
          </Link>
        )}
      </div>
    </Card>
  );
}
