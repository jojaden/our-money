import type { ComponentProps } from "react";
import { num } from "@/lib/format";
import { Input } from "./Input";
import { parseAmount } from "./logic";

type Props = Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type" | "inputMode"> & {
  value: number | null;
  onChange: (value: number | null) => void;
  loading?: boolean;
  bare?: boolean;
  unit?: string;
};

export function AmountInput({ value, onChange, loading, bare, unit = "원", id, "aria-describedby": description, className = "input amount", placeholder = "–", ...props }: Props) {
  const unitId = !bare && id ? `${id}-unit` : undefined;
  const input = (
    <Input
      {...props}
      id={id}
      aria-describedby={[description, unitId].filter(Boolean).join(" ") || undefined}
      className={className}
      inputMode="numeric"
      autoComplete="off"
      placeholder={loading ? "불러오는 중" : placeholder}
      disabled={props.disabled || loading}
      aria-busy={loading || undefined}
      value={loading || value === null ? "" : num(value)}
      onChange={(event) => {
        const next = parseAmount(event.target.value);
        if (next !== undefined) onChange(next);
      }}
    />
  );
  if (bare) return input;
  return (
    <div className="amount-input-wrap">
      {input}
      <span className="amount-input-unit" id={unitId} aria-hidden={!unitId || undefined}>{unit}</span>
    </div>
  );
}
