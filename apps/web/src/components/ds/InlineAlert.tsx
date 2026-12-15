import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

export function InlineAlert({ children, error = false, }: { children: ReactNode; error?: boolean }) {
  return (
    <div className="notice" style={{ marginBottom: 12 }} role={error ? "alert" : "note"}>
      <AlertTriangle aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}
