import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Icon } from "./Icon";

export function InlineAlert({ children, error = false, }: { children: ReactNode; error?: boolean }) {
  return (
    <div className="notice" style={{ marginBottom: 12 }} role={error ? "alert" : "note"}>
      <Icon icon={AlertTriangle} />
      <span>{children}</span>
    </div>
  );
}
