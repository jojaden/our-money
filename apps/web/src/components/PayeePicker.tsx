"use client";

import { Label } from "./ds/Label";
import { Input } from "./ds/Input";
import { SearchField } from "./ds/SearchField";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Icon } from "./ds/Icon";
import type { Account } from "@/lib/types";
import { useData } from "@/lib/store";
import { BANKS, canonicalInstitution } from "@/lib/institutions";
import { MAX_PAYEE } from "@/lib/payee";
import { itemPayees } from "@/lib/suggest";
import { useBackToClose } from "./ds/Layer";
import { Sheet } from "./ds/Sheet";
import { Button } from "./ds/Button";
import { InstitutionLogo } from "./ds/InstitutionLogo";

/** 고른 받는 곳: 내 카드·통장(toAcc) 또는 글(toName, "받는 분 · 은행 계좌번호") — 하나만 */
export interface Payee {
  toAcc: string | null;
  toName: string;
}

/**
 * 받는 곳 고르기 (docs/design-system/components/ItemSheet "어디로 보내요") — 항목 시트의 받는 곳 칸을 누르면 그 위에 열린다.
 * 1 "어디로 보내요?": 최근 적은 곳 · 내 카드·통장 · 은행·증권 로고(찾기). 내 것·최근 것은 누르면 바로 끝
 * 2 "○○ 계좌번호": 은행을 고르면 계좌번호와 받는 분(선택)을 적는다. 글은 "받는 분 · 은행 계좌번호" — 체크에서 번호만 복사된다
 * 지갑 AddPass 의 기관 고르기와 같은 찾기 칸·로고 격자. 단계마다 뒤로 가기 기록 한 칸(뒤로 가기는 2 → 1 → 닫힘).
 */
export function PayeePicker({
  open,
  onOpenChange,
  exclude,
  onPick,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** 고를 수 없는 내 카드·통장 (돈이 나가는 곳) */
  exclude: Set<string>;
  onPick: (v: Payee) => void;
}) {
  const { data } = useData();
  const [step, setStep] = useState<"pick" | "number">("pick");
  const [query, setQuery] = useState("");
  const [inst, setInst] = useState("");
  const [number, setNumber] = useState("");
  const [who, setWho] = useState("");
  const [tried, setTried] = useState(false);
  // 열 때만 비운다 (그리는 도중에 — effect 안 setState 를 피한다)
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setStep("pick");
      setQuery("");
      setInst("");
      setNumber("");
      setWho("");
      setTried(false);
    }
  }
  useBackToClose(open && step === "number", (v) => !v && setStep("pick"));
  // 계좌번호 단계로 넘어가면 번호 칸에 초점 (키보드는 이때 처음 뜬다)
  const advanced = useRef(false);
  useEffect(() => {
    if (!advanced.current || step !== "number") return;
    advanced.current = false;
    document.getElementById("pp-number")?.focus({ preventScroll: true });
  }, [step]);

  const pick = (v: Payee) => {
    onPick(v);
    onOpenChange(false);
  };
  const pickInst = (n: string) => {
    setInst(canonicalInstitution(n));
    advanced.current = true;
    setStep("number");
  };

  // 최근 적은 곳 (글로 적은 받는 곳, 최근 순으로 넷)
  const recent = [...new Set(itemPayees(data).sort((a, b) => b.at.localeCompare(a.at)).map((s) => s.text.trim()).filter(Boolean))].slice(0, 4);
  const mine: Account[] = data.accounts.filter((a) => !a.archived && !exclude.has(a.id)).sort((x, y) => (x.kind === y.kind ? x.sort - y.sort : x.kind === "bank" ? -1 : 1));
  // 은행·증권 찾기: 띄어쓰기·대소문자 없이 몇 글자로
  const q = query.replace(/\s+/g, "").toLowerCase();
  const hit = (n: string) => !q || n.replace(/\s+/g, "").toLowerCase().includes(q);
  const groups: [string, string[]][] = [
    ["은행", BANKS.filter((n) => !n.endsWith("증권")).filter(hit)],
    ["증권", BANKS.filter((n) => n.endsWith("증권")).filter(hit)],
  ];
  const exact = BANKS.some((n) => n.replace(/\s+/g, "").toLowerCase() === q);

  const digits = number.replace(/\D/g, "");
  const numberError = digits.length > 0 ? null : "계좌번호를 적어 주세요";
  const save = () => {
    if (numberError) {
      setTried(true);
      document.getElementById("pp-number")?.focus();
      return;
    }
    const acc = `${inst} ${number.trim()}`.trim();
    pick({ toAcc: null, toName: (who.trim() ? `${who.trim()} · ${acc}` : acc).slice(0, MAX_PAYEE) });
  };

  return (
    <Sheet
      open={open}
      page
      onOpenChange={onOpenChange}
      className="payee-picker"
      // 입력 시트 공통: 닫기(×)는 늘, 번호·받는 분을 적었으면 끌어내리기로는 닫지 않는다
      keep={step === "number" && (number.trim() !== "" || who.trim() !== "")}
      title={step === "pick" ? "어디로 보내요?" : `${inst} 계좌번호`}
      footer={
        step === "number" && (
          <>
            <Button variant="tinted" onClick={() => window.history.back()}>
              이전
            </Button>
            <Button size="lg" block onClick={save}>
              넣기
            </Button>
          </>
        )
      }
    >
      {step === "pick" ? (
        <div className="ap-inst">
          {recent.length > 0 && !q && (
            <>
              <p className="ap-group">최근 적은 곳</p>
              <div className="chips">
                {recent.map((t) => (
                  <button key={t} type="button" className="chip" onClick={() => pick({ toAcc: null, toName: t })}>
                    {t}
                  </button>
                ))}
              </div>
            </>
          )}
          {mine.length > 0 && !q && (
            <>
              <p className="ap-group">내 카드·통장</p>
              <div className="ap-grid">
                {mine.map((a) => (
                  <button key={a.id} type="button" className="ap-tile" onClick={() => pick({ toAcc: a.id, toName: "" })}>
                    <InstitutionLogo name={a.institution || a.name} size={36} />
                    <span>{a.name}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="ap-search" style={{ marginTop: recent.length || mine.length ? 18 : 0 }}>
            <Icon icon={Search} />
            <SearchField className="" onClear={() => setQuery("")} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="은행·증권사 이름 찾기" aria-label="은행·증권사 이름 찾기" autoComplete="off" maxLength={30} />
          </div>
          {groups.map(
            ([group, list]) =>
              list.length > 0 && (
                <div key={group} role="group" aria-label={group}>
                  <p className="ap-group">{group}</p>
                  <div className="ap-grid">
                    {list.map((n) => (
                      <button key={n} type="button" className="ap-tile" onClick={() => pickInst(n)}>
                        <InstitutionLogo name={n} size={36} />
                        <span>{n}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ),
          )}
          {q && !exact && (
            <button type="button" className="ap-own" onClick={() => pickInst(query.trim())}>
              ‘{query.trim()}’ 그대로 쓰기
            </button>
          )}
        </div>
      ) : (
        <div
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLInputElement && !e.nativeEvent.isComposing) {
              e.preventDefault();
              save();
            }
          }}
        >
          <div className="field">
            <Label htmlFor="pp-number">계좌번호</Label>
            <Input
              id="pp-number"
              className="input"
              value={number}
              onChange={(e) => setNumber(e.target.value.replace(/[^\d -]/g, ""))}
              inputMode="numeric"
              autoComplete="off"
              maxLength={30}
              placeholder="예: 123-456-789012"
              error={tried && numberError ? "pp-number-err" : undefined}
            />
            {tried && numberError && (
              <p className="help error" id="pp-number-err">
                {numberError}
              </p>
            )}
          </div>
          <div className="field">
            <Label htmlFor="pp-who">받는 분 (선택)</Label>
            <Input id="pp-who" className="input" value={who} onChange={(e) => setWho(e.target.value)} placeholder="예: 관리사무소, 집주인" autoComplete="off" maxLength={20} />
          </div>
          <p className="help">체크에서 이 계좌번호를 눌러 복사할 수 있어요.</p>
        </div>
      )}
    </Sheet>
  );
}
