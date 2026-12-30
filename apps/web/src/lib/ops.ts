import type { Row, TableName } from "./types";

/** 저장 한 건. 여러 건을 한 번에 보내면 한 트랜잭션으로 처리된다 (apply_batch) */
export type Op =
  | { table: TableName; op: "upsert"; rows: Record<string, unknown>[]; ignore_duplicates?: boolean }
  | { table: TableName; op: "delete"; ids: string[] };

export function upsertOp<T extends TableName>(table: T, rows: Row<T>[], opts?: { ignoreDuplicates?: boolean }): Op {
  return { table, op: "upsert", rows: rows as unknown as Record<string, unknown>[], ...(opts?.ignoreDuplicates ? { ignore_duplicates: true } : {}) };
}
export function deleteOp(table: TableName, ids: string[]): Op {
  return { table, op: "delete", ids };
}
