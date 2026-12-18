"use client";

import { useEffect, useState } from "react";
import { LogIn } from "lucide-react";
import { Icon } from "./ds/Icon";
import { Button } from "./ds/Button";

/**
 * 따뜻한 무대 — 로그인·로딩·연결 실패가 같이 쓰는 화면 (docs/design-system/components/Login·Loading).
 * 앱 아이콘을 입체로 옮긴 지붕과 두 사람의 동전, 바닥 그림자, 곁의 금빛 동전 둘.
 * motion: "bob" 은 브랜드가 떠올랐다 내려오고(로그인), "meet" 는 두 동전이 다가갔다 멀어진다(로딩). 둘 다 transform 만 움직인다.
 */
function Scene({ motion }: { motion: "bob" | "meet" }) {
  return (
    <div className={`scene ${motion}`} aria-hidden="true">
      <span className="obj far" />
      <span className="obj near" />
      <span className="floor" />
      <div className="brand">
        <svg className="roof" viewBox="0 0 124 48">
          <polyline points="12 40 62 10 112 40" />
        </svg>
        <div className="pair">
          <span className="coin a" />
          <span className="coin b">
            <span className="lens" />
          </span>
        </div>
      </div>
    </div>
  );
}

/** 상태 막대 색을 무대 가장자리색(warm-100)에 맞춘다 — 홈 화면 앱에서 무대가 상태 막대까지 이어지게 */
function useWarmBar() {
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const before = meta?.getAttribute("content");
    meta?.setAttribute("content", getComputedStyle(document.documentElement).getPropertyValue("--stage-warm-100").trim());
    return () => {
      if (before) meta?.setAttribute("content", before);
    };
  }, []);
}

/** 로그인 전·등록 안 된 계정·연결 실패: 무대 + 인사 + 엄지가 닿는 아래쪽 버튼 하나 */
export function StageScreen({
  title,
  body,
  action,
  onAction,
  primary = true,
  fine,
  login = false,
}: {
  title: string;
  body: React.ReactNode;
  action: string;
  onAction: () => void;
  primary?: boolean;
  fine?: string;
  login?: boolean;
}) {
  useWarmBar();
  return (
    <main className="stage-screen">
      <Scene motion="bob" />
      <div className="copy">
        <h1>{title}</h1>
        <p>{body}</p>
      </div>
      <div className="actions">
        <Button size="lg" block className={primary ? undefined : "stage-secondary"} onClick={onAction}>
          {login && <Icon icon={LogIn} />}
          {action}
        </Button>
        {fine && <p className="fine">{fine}</p>}
      </div>
    </main>
  );
}

/**
 * 처음 데이터를 받는 동안 (이 기기 저장본이 없을 때만 — 처음 로그인, 달력 밖 화면이 나머지를 기다릴 때).
 * 바탕·상태 막대는 앱과 같은 ground 라 화면이 바뀌어도 색이 튀지 않는다. 0.6초 안에 끝나면 빈 바탕만 스친다(CSS 지연).
 * 8초가 넘으면 "연결이 느려요" 한 줄을 더한다.
 */
export function LoadingScreen() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(t);
  }, []);
  return (
    <main className="stage-screen loading" role="status" aria-live="polite">
      <Scene motion="meet" />
      <div className="copy">
        <h1>한지붕 기록을 불러오고 있어요</h1>
        {slow && <p>연결이 느려요. 조금만 기다려 주세요</p>}
      </div>
    </main>
  );
}
