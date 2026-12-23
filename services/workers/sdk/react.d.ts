import type { DatabaseRow, Query } from './index';

export function useWorkerContext(): import('./index').WorkerContext | null;
export function useWorkerTheme(): import('./index').WorkerTheme | null;
export function useTheme(): import('./preferences').WorkerThemeMode;
export function useContrastMode(): import('./preferences').WorkerContrastMode;
export function useViewer(): {id:string} | null;
type UserReference = string | {id:string} | null;
type UserField<K extends string> = {status:'loading'} | {status:'error';error:Error} | ({status:'success'} & Record<K,string|null>);
export function useUserName(user:UserReference): UserField<'name'>;
export function useUserAvatarUrl(user:UserReference): UserField<'avatarUrl'>;
export function useUserEmail(user:UserReference): UserField<'email'>;
export function useDatabase(binding: string, options?: Query, keyed?: boolean): {
  loading: boolean;
  data?: { rows: DatabaseRow[]; has_more: boolean; total: number; next_cursor: string | null };
  error?: Error;
};
export function useCurrentRow(): { loading: boolean; data?: DatabaseRow; error?: Error };
