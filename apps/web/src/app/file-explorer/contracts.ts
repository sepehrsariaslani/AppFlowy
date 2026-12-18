export interface ExplorerItem {
  id: string;
  parent_id: string | null;
  name: string;
  mime_type: string | null;
  size: number;
  favorite: boolean;
  tags: string[];
  created_at: string;
  updated_at: string;
  trashed_at: string | null;
  trash_root_id: string | null;
}

export interface ExplorerUpdate {
  name?: string;
  parent_id?: string;
  move_to_root?: boolean;
  favorite?: boolean;
  tags?: string[];
}

export type ExplorerOperation =
  | { op: 'list' }
  | { op: 'folder'; name: string; parent_id: string | null }
  | { op: 'upload'; file: File; parent_id: string | null }
  | { op: 'update'; id: string; changes: ExplorerUpdate }
  | { op: 'trash' | 'restore' | 'purge' | 'content'; id: string };

export interface ExplorerInit {
  type: 'file-explorer-init';
  language: 'fa' | 'en';
  mode: 'light' | 'dark';
  labels: Record<string, string>;
  tokens: Record<string, string>;
  initialId: string | null;
  linkBase: string;
  canWrite: boolean;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isExplorerRequest(value: unknown): value is {
  type: 'file-explorer-request'; requestId: string; operation: ExplorerOperation;
} {
  if (!isRecord(value) || value.type !== 'file-explorer-request' || typeof value.requestId !== 'string'
    || value.requestId.length > 100 || !isRecord(value.operation)) return false;
  const op = value.operation;
  const id = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  const parent = (v: unknown) => v === null || id(v);
  if (op.op === 'list') return true;
  if (op.op === 'folder') return typeof op.name === 'string' && parent(op.parent_id);
  if (op.op === 'upload') return op.file instanceof File && parent(op.parent_id);
  if (['trash', 'restore', 'purge', 'content'].includes(String(op.op))) return id(op.id);
  if (op.op !== 'update' || !id(op.id) || !isRecord(op.changes)) return false;
  const c = op.changes;
  return Object.keys(c).every((key) => ['name', 'parent_id', 'move_to_root', 'favorite', 'tags'].includes(key))
    && (c.name === undefined || typeof c.name === 'string')
    && (c.parent_id === undefined || id(c.parent_id))
    && (c.move_to_root === undefined || typeof c.move_to_root === 'boolean')
    && (c.favorite === undefined || typeof c.favorite === 'boolean')
    && (c.tags === undefined || (Array.isArray(c.tags) && c.tags.every((tag) => typeof tag === 'string')));
}
