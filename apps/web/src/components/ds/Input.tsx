import { useRef, type ComponentProps } from "react";
import { X } from "lucide-react";
import { Icon } from "./Icon";

type Props = ComponentProps<"input"> & {
  error?: string;
  clear?: { label: string; onClear: () => void };
};

export function Input({ error, clear, ref, className = "input", "aria-describedby": description, ...props }: Props) {
  const field = useRef<HTMLInputElement>(null);
  const describedBy = [description, error].filter(Boolean).join(" ") || undefined;
  const input = <input {...props} className={className} ref={clear ? field : ref} aria-invalid={error ? true : props["aria-invalid"]} aria-describedby={describedBy} />;
  if (!clear) return input;
  return (
    <div className="input-clear-wrap">
      {input}
      <button
        type="button"
        className="input-clear"
        aria-label={clear.label}
        hidden={!props.value}
        disabled={props.disabled || props.readOnly}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          clear.onClear();
          field.current?.focus();
        }}
      >
        <Icon icon={X} size={16} />
      </button>
    </div>
  );
}
