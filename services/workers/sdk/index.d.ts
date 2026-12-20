export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Cells = Record<string, Json>;
export interface Query { limit?: number; cursor?: string; search?: string;
  filters?: { operator: 'and' | 'or'; conditions: { field_id: string; operator: string; value?: Json }[] };
  sorts?: { field_id: string; direction: 'asc' | 'desc' }[] }
export const databases: {
  schema(binding: string): Promise<{ id: string; fields: { id: string; name: string; field_type: string }[] }>;
  subscribe(binding: string, options: Query, listener: (result: { rows: unknown[]; has_more: boolean; total: number }) => void, onError?: (error: Error) => void): () => void;
  query(binding: string, options?: Query): Promise<{ rows: unknown[]; has_more: boolean; total: number; next_cursor: string | null }>;
  get(binding: string, rowId: string): Promise<{ cells: Cells; revision: string }>;
  create(binding: string, cells: Cells): Promise<{ row_id: string }>;
  update(binding: string, rowId: string, cells: Cells, revision: string): Promise<unknown>;
};
export const state: {
  get(key: string): Promise<{ value: Json; revision: number } | null>;
  set(key: string, value: Json, revision: number): Promise<{ revision: number }>;
};
export const secrets: { get(name: string): Promise<string> };
export const http: { fetch(url: string, options?: { method?: string; headers?: Record<string, string>; body?: string }): Promise<{ status: number; body: string }> };
export const pacer: { status(name: string): Promise<{ retryAfterMs: number }>; wait(name: string): Promise<void> };
export function log(...values: Json[]): Promise<void>;
export const sync: {
  state: typeof state; databases: typeof databases;
  reconcile(binding: string, records: { key: string; cells: Cells }[], mode?: 'incremental' | 'replace'): Promise<{ created: number; updated: number; removed: number }>;
};

export const oauth: { fetch(provider: string, url: string, options?: { method?: string; headers?: Record<string, string>; body?: string }): Promise<{ status: number; body: string }> };
