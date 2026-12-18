"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { Icon } from "./ds/Icon";
import { Sheet } from "./ds/Sheet";
import { Button } from "./ds/Button";
import { afterSheet } from "./ds/Layer";
import { useTween } from "./ds/Progress";
import { BudgetCard } from "./BudgetCard";
import { HeadAction } from "./MonthHeader";
import { SCENE_ART } from "./homeSceneArt";
import { useData } from "@/lib/store";
import { livingStatus, monthRow, periodOf, periodProgress } from "@/lib/calc";
import { monthLabel, num, parseYmd } from "@/lib/format";
import { dayPart, msToNextPart, type DayPart } from "@/lib/today";

/**
 * 화면은 데이터가 준비된 뒤(Shell 의 LoadingScreen 다음)에만 그려져 첫 렌더에서 기기 시각을 읽어도 hydration 과 어긋나지 않는다.
 * 다시 들어올 때(앱 복귀)와 06·18시 경계에서만 바꾼다(멈춰 있는 동안 반복 움직임 없음).
 */
function useDayPart(): DayPart {
  const [part, setPart] = useState<DayPart>(() => dayPart(new Date()));
  useEffect(() => {
    let timer = 0;
    const sync = () => {
      const now = new Date();
      setPart(dayPart(now));
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, msToNextPart(now) + 1000);
    };
    const onShow = () => document.visibilityState === "visible" && sync();
    sync();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, []);
  return part;
}

function dateText(ymd: string) {
  const d = parseYmd(ymd);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

/**
 * 홈 머리 — 한 채와 평원 위에 남은 공동 생활비 하나만 크게 둔다(docs/design-system/components/HomeScene).
 * 누르면 생활비 상세(진행 막대·속도·하루 쓸 돈·결제수단)를 시트로 연다. 위쪽 막대(달 고르기·알림·설정)는 이 위에 겹친다.
 */
export function HomeScene() {
  const { data, month, today } = useData();
  const part = useDayPart();
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const fig = useRef<HTMLSpanElement>(null);
  const status = livingStatus(data, month, today);
  const over = status.left < 0;
  const cycle = data.settings.cycle_start;
  const prog = periodProgress(month, cycle, today);
  const last = periodOf(month, cycle).last;
  const when =
    prog.state === "current"
      ? `${dateText(last)}까지 ${prog.daysLeft}일 남음`
      : prog.state === "past"
        ? `${dateText(last)}에 끝난 달${monthRow(data, month)?.closed_at ? " · 마감" : ""}`
        : `${dateText(periodOf(month, cycle).start)}부터`;

  // 풍경 색은 <html data-scene> 에서 고른다 — 위쪽 막대도 같은 하늘 위에 있어 같은 글자색을 읽는다(밝은 테마의 밤 하늘). 첫 그림 전에 둔다
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.scene = part;
    return () => {
      delete root.dataset.scene;
    };
  }, [part]);

  const left = Math.abs(status.left);
  // 달·초과 여부가 바뀌면 이어 세지 않는다 — 다른 뜻의 값 사이를 가짜 금액으로 지나가지 않게
  useTween(`scene-living-${month}-${over ? "over" : "left"}`, [left], [left], ([v]) => {
    const text = num(Math.round(v));
    // 큰 글자에서 넘치지 않게 쉼표 뒤에만 줄바꿈 자리를 둔다 (BudgetCard 와 같은 방식)
    if (fig.current && fig.current.textContent !== text) fig.current.replaceChildren(...text.split(",").flatMap((g, i) => (i ? [",", document.createElement("wbr"), g] : [g])));
  });

  const label = over ? "공동 생활비 초과" : "남은 공동 생활비";
  return (
    <header className="page-head home-scene" data-month-head="">
      <h1 className="sr-only">{monthLabel(month)}</h1>
      <div className="scene-sky">
        <button type="button" className="scene-sum" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          <span className="scene-label">
            {label}
            <Icon icon={ChevronRight} />
          </span>
          <span className="scene-fig">
            <span className="sr-only">{num(left)}원</span>
            <span aria-hidden="true">
              <span ref={fig} />
              <span className="won">원</span>
            </span>
          </span>
          <span className="scene-when">{when}</span>
        </button>
      </div>
      <svg className="scene-art" viewBox="0 0 390 140" preserveAspectRatio="xMidYMax slice" aria-hidden="true" dangerouslySetInnerHTML={{ __html: SCENE_ART }} />
      <HeadAction />
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="공동 생활비"
        headerAction={
          <Button
            variant="plain"
            size="sm"
            onClick={() => {
              // 시트가 쌓은 뒤로가기 기록이 빠진 뒤에 옮긴다 (먼저 옮기면 그 뒤로가기가 가계부를 되돌린다)
              afterSheet(() => router.push("/ledger"));
              setOpen(false);
            }}
          >
            가계부
          </Button>
        }
      >
        <BudgetCard id="living-h" bucket="living" title={`${monthLabel(month)} 예산`} status={status} />
      </Sheet>
    </header>
  );
}
