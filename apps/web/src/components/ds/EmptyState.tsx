import { Button } from "./Button";

export function EmptyState({ title, body, action, onAction, error = false }: { title: string; body?: string; action?: string; onAction?: () => void; error?: boolean }) {
  return (
    <div className={`empty empty-state ${error ? "error" : ""}`} role={error ? "alert" : undefined}>
      <p className="es-title">{title}</p>
      {body && <p className="es-body">{body}</p>}
      {action && onAction && (
        <Button variant="tinted" size="sm" onClick={onAction}>
          {action}
        </Button>
      )}
    </div>
  );
}
