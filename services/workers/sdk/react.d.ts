import type { DatabaseRow, Query } from './index';

export function useWorkerContext(): import('./index').WorkerContext | null;
export function useWorkerTheme(): import('./index').WorkerTheme | null;
export function useDatabase(binding: string, options?: Query, keyed?: boolean): {
  loading: boolean;
  data?: { rows: DatabaseRow[]; has_more: boolean; total: number; next_cursor: string | null };
  error?: Error;
};
export function useCurrentRow(): { loading: boolean; data?: DatabaseRow; error?: Error };
