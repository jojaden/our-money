"use client";

import { Label } from "./ds/Label";
import { Input } from "./ds/Input";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { Icon } from "./ds/Icon";
import type { Category } from "@/lib/types";
import { useData } from "@/lib/store";
import { Sheet } from "./ds/Sheet";
import { AmountInput } from "./ds/AmountInput";
import { amountError, MAX_SPENDING } from "./ds/logic";
import { Button } from "./ds/Button";

function newId(prefix: string) {
  return `${prefix}-${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Date.now().toString(36)}`;
}

export function CategorySheet({ open, onOpenChange, category }: { open: boolean; onOpenChange: (v: boolean) => void; category?: Category }) {
  const { data, upsert, remove, toast } = useData();
  const [name, setName] = useState("");
  const [budget, setBudget] = useState<number | null>(null);
  const [tried, setTried] = useState(false);
  const nameError = name.trim() ? null : "이름을 적어 주세요.";
  const budgetError = amountError(budget, MAX_SPENDING);

  useEffect(() => {
    if (!open) return;
    setName(category?.name ?? "");
    setBudget(category?.budget ?? null);
    setTried(false);
  }, [open, category]);

  const save = async () => {
    if (nameError || budgetError) {
      setTried(true);
      requestAnimationFrame(() => document.getElementById(nameError ? "cat-name" : "cat-budget")?.focus());
      return;
    }
    onOpenChange(false);
    const ok = await upsert("categories", [
      { id: category?.id ?? newId("cat"), name: name.trim(), budget: budget ?? 0, sort: category?.sort ?? Math.max(0, ...data.categories.map((c) => c.sort)) + 1, rev: category?.rev },
    ]);
    if (ok) toast("저장했어요");
  };

  return (
    <Sheet
      open={open}
      page
      onOpenChange={onOpenChange}
      title={category ? category.name : "분류 추가"}
      headerAction={
        category && (
          <Button
            variant="danger"
            size="sm"
            onClick={async () => {
              const backup = category;
              onOpenChange(false);
              if (!(await remove("categories", [category.id]))) return;
              toast("분류를 지웠어요. 기존 기록은 미분류가 돼요.", () => void upsert("categories", [backup]));
            }}
          >
            <Icon icon={Trash2} /> 삭제
          </Button>
        )
      }
      footer={
        <Button
          size="lg"
          block
          onClick={() => void save()}
        >
          저장
        </Button>
      }
    >
      <div className="field">
        <Label htmlFor="cat-name">이름</Label>
        <Input id="cat-name" error={tried && nameError ? "cat-name-error" : undefined} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 장보기" maxLength={20} />
        {tried && nameError && <p className="help error" id="cat-name-error">{nameError}</p>}
      </div>
      <div className="field">
        <Label htmlFor="cat-budget">한 달 예산</Label>
        <AmountInput id="cat-budget" value={budget} onChange={setBudget} aria-describedby="cat-budget-help" error={tried && budgetError ? "cat-budget-error" : undefined} />
        {tried && budgetError && <p className="help error" id="cat-budget-error">{budgetError}</p>}
        <p className="help" id="cat-budget-help">비워 두면 예산 없이 사용액만 보여줘요.</p>
      </div>
    </Sheet>
  );
}
