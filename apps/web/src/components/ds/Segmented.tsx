import { RadioGroup, radioTab } from "./RadioGroup";

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  const n = options.length;
  const any = options.some((o) => o.value === value);
  return (
    <RadioGroup className="seg" aria-label={label}>
      {/* 아직 아무것도 고르지 않았으면(값이 선택지에 없음) 고른 것처럼 보이지 않게 손잡이를 그리지 않는다 */}
      {any && <span className="thumb" aria-hidden="true" style={{ width: `calc((100% - 6px) / ${n})`, transform: `translateX(${idx * 100}%)` }} />}
      {options.map((o, i) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} tabIndex={radioTab(value === o.value, i, any)} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </RadioGroup>
  );
}
