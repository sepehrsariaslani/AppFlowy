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

export type SourceLocation =
  | { kind: 'databases' }
  | { kind: 'pages' }
  | { kind: 'rows'; databaseId: string; viewId: string }
  | { kind: 'page'; pageId: string }
  | { kind: 'row'; databaseId: string; viewId: string; rowId: string };

export type FileSource = Extract<SourceLocation, { kind: 'page' | 'row' }>;

export interface SourceEntry {
  id: string;
  name: string;
  description?: string;
  location?: SourceLocation;
  file?: { source: FileSource; mime: string; externalUrl?: string };
  cover?: { id: string; source: FileSource; mime: string };
  href?: string;
}

export interface SourcePage {
  entries: SourceEntry[];
  next: number | null;
}

export type ExplorerOperation =
  | { op: 'list' }
  | { op: 'sources'; location: SourceLocation; offset: number }
  | { op: 'source-content'; source: FileSource; id: string }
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

const isId = (v: unknown): v is string => typeof v === 'string'
  && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

function isSourceLocation(value: unknown, fileOnly = false): boolean {
  if (!isRecord(value)) return false;
  if (value.kind === 'page') return isId(value.pageId);
  if (value.kind === 'row') return isId(value.databaseId) && isId(value.viewId) && isId(value.rowId);
  if (fileOnly) return false;
  if (value.kind === 'rows') return isId(value.databaseId) && isId(value.viewId);
  return value.kind === 'databases' || value.kind === 'pages';
}

export function isExplorerRequest(value: unknown): value is {
  type: 'file-explorer-request'; requestId: string; operation: ExplorerOperation;
} {
  if (!isRecord(value) || value.type !== 'file-explorer-request' || typeof value.requestId !== 'string'
    || value.requestId.length > 100 || !isRecord(value.operation)) return false;
  const op = value.operation;
  const id = isId;
  const parent = (v: unknown) => v === null || id(v);
  if (op.op === 'list') return true;
  if (op.op === 'sources') return isSourceLocation(op.location)
    && Number.isSafeInteger(op.offset) && Number(op.offset) >= 0 && Number(op.offset) <= 1_000_000;
  if (op.op === 'source-content') return isSourceLocation(op.source, true)
    && typeof op.id === 'string' && /^[a-zA-Z0-9_:-]{1,300}$/.test(op.id);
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
