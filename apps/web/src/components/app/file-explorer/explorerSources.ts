import { v5 as uuidv5 } from 'uuid';
import * as Y from 'yjs';

import type { FileSource, SourceEntry, SourceLocation, SourcePage } from '@/app/file-explorer/contracts';

type Read = (path: string) => Promise<unknown>;
type RecordValue = Record<string, unknown>;
type StoredFile = { id: string; name: string; mime: string; path?: string; externalUrl?: string };
type Field = { id: string; name: string; field_type: string; is_primary: boolean; cellKey?: string };
type Detail = { id: string; cells: RecordValue; has_doc: boolean; rowState?: { version: number; doc_state: number[] } };
type View = { view_id: string; name: string; layout: number | string; children?: View[] };
type Database = { database_id: string; views: { view_id: string; name: string; is_container: boolean; embedded: boolean }[] };

export class SourceUnavailable extends Error {}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const part = /^[a-zA-Z0-9_-]{1,256}$/;
const record = (v: unknown): v is RecordValue => !!v && typeof v === 'object' && !Array.isArray(v);
const array = <T>(v: unknown): T[] => {
  if (!Array.isArray(v)) throw new Error('Invalid source response');
  return v as T[];
};
const validPart = (v: unknown): v is string => typeof v === 'string' && part.test(v);
const storedId = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,255}$/.test(v);
const mimeTypes: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  avif: 'image/avif', pdf: 'application/pdf', mp3: 'audio/mpeg', wav: 'audio/wav',
  mp4: 'video/mp4', webm: 'video/webm', txt: 'text/plain',
};

export function sourceMime(name: string): string {
  return mimeTypes[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
}

function safeExternal(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch { /* Not a network URL. */ }
}

export function sourceStoragePath(workspace: string, defaultView: string, value: string): string | undefined {
  if (storedId(value) && uuid.test(defaultView)) return `/api/file_storage/${workspace}/v1/blob/${defaultView}/${value}`;
  try {
    const url = new URL(value, 'https://local.invalid');
    const parts = url.pathname.split('/');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
      parts.length !== 8 || parts[1] !== 'api' || parts[2] !== 'file_storage' ||
      parts[3].toLowerCase() !== workspace.toLowerCase() || parts[4] !== 'v1' || parts[5] !== 'blob' ||
      !uuid.test(parts[6]) || !storedId(parts[7])) return;
    return `/api/file_storage/${workspace}/v1/blob/${parts[6]}/${parts[7]}`;
  } catch { return; }
}

function fileFrom(workspace: string, view: string, id: string, data: RecordValue, network = false, hint?: string): StoredFile | undefined {
  if (typeof data.url !== 'string' || !/^[a-zA-Z0-9_:-]{1,300}$/.test(id)) return;
  const name = typeof data.name === 'string' && data.name.trim() ? data.name : id;
  const path = network ? undefined : sourceStoragePath(workspace, view, data.url);
  if (!path && data.url.includes('/api/file_storage/')) return;
  const externalUrl = path ? undefined : safeExternal(data.url);
  if (!path && !externalUrl) return;
  const inferred = sourceMime(name);
  const fallback: Record<string, string> = { image: 'image/*', video: 'video/*', audio: 'audio/*', pdf: 'application/pdf' };
  const mime = inferred === 'application/octet-stream' ? fallback[hint ?? ''] ?? inferred : inferred;
  return { id, name, mime, ...(path ? { path } : { externalUrl }) };
}

async function authorizedCollab(read: Read, workspace: string, id: string, type: number) {
  let state: unknown;
  try { state = await read(`/api/workspace/v1/${workspace}/collab/${id}?collab_type=${type}`); }
  catch (error) {
    if (error instanceof SourceUnavailable) return null;
    throw error;
  }
  if (!record(state) || state.object_id !== id || (state.version !== 0 && state.version !== 1) ||
    !Array.isArray(state.doc_state) || !state.doc_state.length ||
    state.doc_state.some((b) => !Number.isInteger(b) || b < 0 || b > 255)) throw new Error('Invalid collaboration state');
  return state as { object_id: string; version: number; doc_state: number[] };
}

function ownedFiles(files: StoredFile[], owners: Set<string>): StoredFile[] {
  return files.filter((file) => !file.path || owners.has(file.path.split('/').at(-2) ?? ''));
}

async function documentFiles(read: Read, workspace: string, id: string, owners = new Set([id])): Promise<{
  files: StoredFile[]; description?: string; authorized: boolean;
}> {
  const state = await authorizedCollab(read, workspace, id, 0);
  if (!state) return { files: [], authorized: false };
  const doc = new Y.Doc();
  try {
    (state.version === 1 ? Y.applyUpdateV2 : Y.applyUpdate)(doc, Uint8Array.from(state.doc_state));
    const document = doc.getMap('data').get('document');
    const blocks = document instanceof Y.Map && document.get('blocks');
    const meta = document instanceof Y.Map && document.get('meta');
    const children = meta instanceof Y.Map && meta.get('children_map');
    const texts = meta instanceof Y.Map && meta.get('text_map');
    const root = document instanceof Y.Map && blocks instanceof Y.Map && blocks.get(document.get('page_id'));
    if (doc.store.pendingStructs || doc.store.pendingDs || !(root instanceof Y.Map) || root.get('ty') !== 'page' ||
      !(blocks instanceof Y.Map) || !(children instanceof Y.Map) || !(texts instanceof Y.Map)) throw new Error('Invalid document');
    const files: StoredFile[] = [];
    const seen = new Set<string>();
    let description: string | undefined;
    function visit(parent: Y.Map<unknown>, depth: number) {
      if (depth > 50) throw new Error('Document too deep');
      const list = children instanceof Y.Map && children.get(parent.get('children') as string);
      if (!(list instanceof Y.Array)) return;
      for (const id of list.toArray()) {
        if (!validPart(id) || seen.has(id) || seen.size >= 10000) throw new Error('Invalid document tree');
        seen.add(id);
        const block = blocks instanceof Y.Map && blocks.get(id);
        if (!(block instanceof Y.Map) || block.get('parent') !== parent.get('id')) throw new Error('Invalid document tree');
        const type = block.get('ty');
        if (['file', 'image', 'video', 'audio', 'pdf'].includes(String(type))) {
          let data: unknown;
          try { data = JSON.parse(String(block.get('data') ?? '{}')); } catch { throw new Error('Invalid block'); }
          if (record(data)) {
            const file = fileFrom(workspace, documentId, 'b:' + id, data,
              data.source === 'network' || data.source === 'unsplash', String(type));
            if (file) files.push(file);
          }
        }
        if (!description && type === 'paragraph') {
          const value = texts instanceof Y.Map && texts.get(block.get('external_id') as string);
          if (value instanceof Y.Text && value.toString().trim()) description = value.toString().slice(0, 240);
        }
        visit(block, depth + 1);
      }
    }
    const documentId = id;
    visit(root, 0);
    return { files: ownedFiles(files, owners), description, authorized: true };
  } finally { doc.destroy(); }
}

function rowFiles(workspace: string, view: string, fields: Field[], detail: Detail): StoredFile[] {
  const result: StoredFile[] = [];
  for (const field of fields) {
    if (!['media', 'file'].includes(String(field.field_type).toLowerCase())) continue;
    const value = detail.cells[field.cellKey ?? field.name];
    if (!record(value) || !Array.isArray(value.files)) continue;
    for (const media of value.files) {
      if (!record(media) || !validPart(media.id) || ![1, 2].includes(Number(media.upload_type))) continue;
      const hint = ({ 1: 'image', 5: 'video', 6: 'audio' } as Record<number, string>)[Number(media.file_type)];
      const file = fileFrom(workspace, view, `f:${field.id}:${media.id}`, media, media.upload_type === 1, hint);
      if (file) result.push(file);
    }
  }
  return result;
}

function rowName(fields: Field[], detail: Detail): string {
  const primary = fields.find((field) => field.is_primary);
  const name = primary && detail.cells[primary.cellKey ?? primary.name];
  if (typeof name === 'string' && name.trim()) return name;
  if (!primary || !detail.rowState) return '';
  const doc = new Y.Doc();
  try {
    (detail.rowState.version === 1 ? Y.applyUpdateV2 : Y.applyUpdate)(doc, Uint8Array.from(detail.rowState.doc_state));
    const row = doc.getMap('data').get('data');
    const cells = row instanceof Y.Map && row.get('cells');
    const cell = cells instanceof Y.Map && cells.get(primary.id);
    const value = cell instanceof Y.Map && cell.get('data');
    return typeof value === 'string' ? value : '';
  } catch { return ''; } finally { doc.destroy(); }
}

function rowDescription(fields: Field[], detail: Detail): string | undefined {
  const field = fields.find((f) => !f.is_primary && /description|شرح|توضیح/i.test(f.name));
  const value = field && detail.cells[field.cellKey ?? field.name];
  return typeof value === 'string' && value.trim() ? value.slice(0, 240) : undefined;
}

function link(workspace: string, view: string, row?: string): string {
  return `/app/${workspace}/${view}${row ? '?r=' + row : ''}`;
}

function fileEntry(source: FileSource, file: StoredFile, href: string): SourceEntry {
  return { id: file.id, name: file.name, file: { source, mime: file.mime, externalUrl: file.externalUrl }, href };
}

function cover(source: FileSource, files: StoredFile[]): SourceEntry['cover'] {
  const image = files.find((file) => file.path && file.mime.startsWith('image/'));
  return image ? { id: image.id, source, mime: image.mime } : undefined;
}

async function batches<T, R>(values: T[], read: (value: T) => Promise<R>): Promise<R[]> {
  const result: R[] = [];
  for (let i = 0; i < values.length; i += 4) result.push(...await Promise.all(values.slice(i, i + 4).map(read)));
  return result;
}

async function pageViews(read: Read, base: string): Promise<View[]> {
  const pages: View[] = [];
  const seen = new Set<string>();
  async function visit(root: View, depth: number) {
    if (!Array.isArray(root.children)) throw new Error('Invalid folder');
    for (const child of root.children) {
      if (!uuid.test(child.view_id) || seen.has(child.view_id)) continue;
      if (seen.size >= 100000) throw new Error('Workspace too large');
      seen.add(child.view_id);
      if (child.layout === 0 || child.layout === 'Document') pages.push(child);
      if (depth === 9) {
        const subtree = await read(`${base}/folder?depth=10&root_view_id=${child.view_id}`) as View;
        if (subtree?.view_id !== child.view_id) throw new Error('Invalid folder');
        await visit(subtree, 0);
      } else if (child.children) await visit(child, depth + 1);
    }
  }
  await visit(await read(`${base}/folder?depth=10`) as View, 0);
  return pages;
}

async function databaseViews(read: Read, workspace: string, databaseId: string): Promise<Set<string>> {
  let offset = 0;
  while (offset <= 1_000_000) {
    const page = await read(`/api/workspace/${workspace}/database?offset=${offset}&limit=200`);
    const legacy = Array.isArray(page);
    const databases = array<Database & { id?: string }>(legacy ? page : (page as { databases?: unknown })?.databases);
    const match = databases.find((db) => (db.database_id ?? db.id) === databaseId);
    if (match) return new Set(array<{ view_id: string }>(match.views).map((view) => view.view_id).filter((id) => uuid.test(id)));
    if (legacy || !(page as { has_more?: boolean }).has_more || !databases.length) break;
    offset += databases.length;
  }
  throw new Error('Database view not found');
}

async function rowContext(read: Read, workspace: string, databaseId: string, viewId: string) {
  const base = `/api/workspace/${workspace}`;
  if (!await authorizedCollab(read, workspace, databaseId, 1)) throw new Error('Access denied');
  const views = await databaseViews(read, workspace, databaseId);
  if (!views.has(viewId)) throw new Error('Database view not found');
  const prefix = `${base}/database/${databaseId}`;
  const [rows, fields] = await Promise.all([read(prefix + '/row'), read(prefix + '/fields')]);
  const names = new Set<string>();
  const uniqueFields = array<Field>(fields).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).map((field) => {
    const cellKey = names.has(field.name) ? `${field.name}-${field.id}` : field.name;
    names.add(cellKey);
    return { ...field, cellKey };
  });
  const owners = new Set([databaseId, ...views]);
  return { prefix, rows: array<{ id: string }>(rows).filter((row) => uuid.test(row.id)), fields: uniqueFields, owners };
}

async function rowDetails(read: Read, workspace: string, prefix: string, ids: string[]): Promise<Detail[]> {
  const states = await batches(ids, async (id) => ({ id, state: await authorizedCollab(read, workspace, id, 4) }));
  const allowed = states.filter((item) => item.state !== null);
  if (!allowed.length) return [];
  const details = array<Detail>(await read(`${prefix}/row/detail?ids=${allowed.map((item) => item.id).join(',')}&with_doc=false`));
  return details.filter((row) => allowed.some((item) => item.id === row.id) && record(row.cells))
    .map((row) => ({ ...row, rowState: allowed.find((item) => item.id === row.id)?.state ?? undefined }));
}

export async function listExplorerSources(read: Read, workspace: string, location: SourceLocation, offset: number): Promise<SourcePage> {
  const base = `/api/workspace/${workspace}`;
  const size = 16;
  if (location.kind === 'databases') {
    const page = await read(`${base}/database?offset=${offset}&limit=${size}`);
    const legacy = Array.isArray(page);
    const raw = legacy ? page : array<Database>((page as { databases?: unknown })?.databases);
    const databases = (legacy ? raw.slice(offset, offset + size) : raw) as (Database & { id?: string })[];
    const entries = (await batches(databases, async (db): Promise<SourceEntry | null> => {
      if (!db.database_id && db.id) db = { ...db, database_id: db.id };
      if (!uuid.test(db.database_id) || !Array.isArray(db.views) ||
        !await authorizedCollab(read, workspace, db.database_id, 1)) return null;
      const view = db.views.find((v) => v.is_container && uuid.test(v.view_id)) ??
        db.views.find((v) => !v.embedded && uuid.test(v.view_id));
      return view ? { id: db.database_id, name: view.name || view.view_id,
        location: { kind: 'rows', databaseId: db.database_id, viewId: view.view_id }, href: link(workspace, view.view_id) } : null;
    })).filter((entry): entry is SourceEntry => entry !== null);
    const more = legacy ? offset + databases.length < raw.length : (page as { has_more?: boolean }).has_more;
    return { entries, next: more && databases.length ? offset + databases.length : null };
  }
  if (location.kind === 'pages') {
    const pages = await pageViews(read, base);
    const entries = (await batches(pages.slice(offset, offset + size), async (page): Promise<SourceEntry | null> => {
      const result = await documentFiles(read, workspace, page.view_id);
      if (!result.files.length) return null;
      const source: FileSource = { kind: 'page', pageId: page.view_id };
      return { id: page.view_id, name: page.name || page.view_id, description: result.description,
        location: source, cover: cover(source, result.files), href: link(workspace, page.view_id) };
    })).filter((entry): entry is SourceEntry => entry !== null);
    return { entries, next: offset + size < pages.length ? offset + size : null };
  }
  if (location.kind === 'rows') {
    const { prefix, rows, fields, owners } = await rowContext(read, workspace, location.databaseId, location.viewId);
    const details = await rowDetails(read, workspace, prefix, rows.slice(offset, offset + size).map((r) => r.id));
    const entries = await batches(details, async (detail): Promise<SourceEntry> => {
      const source: FileSource = { kind: 'row', databaseId: location.databaseId, viewId: location.viewId, rowId: detail.id };
      const rowOwners = new Set([...owners, detail.id]);
      const files = ownedFiles(rowFiles(workspace, location.viewId, fields, detail), rowOwners);
      if (detail.has_doc && !cover(source, files)) {
        const documentId = uuidv5('document_id', detail.id);
        files.push(...(await documentFiles(read, workspace, documentId, new Set([...rowOwners, documentId]))).files);
      }
      return { id: detail.id, name: rowName(fields, detail), description: rowDescription(fields, detail),
        location: source, cover: cover(source, files), href: link(workspace, location.viewId, detail.id) };
    });
    return { entries, next: offset + size < rows.length ? offset + size : null };
  }
  if (offset) return { entries: [], next: null };
  const result = await sourceFiles(read, workspace, location);
  const href = location.kind === 'page' ? link(workspace, location.pageId) : link(workspace, location.viewId, location.rowId);
  return { entries: result.map((file) => fileEntry(location, file, href)), next: null };
}

async function sourceFiles(read: Read, workspace: string, source: FileSource): Promise<StoredFile[]> {
  if (source.kind === 'page') return (await documentFiles(read, workspace, source.pageId)).files;
  const { prefix, rows, fields, owners } = await rowContext(read, workspace, source.databaseId, source.viewId);
  if (!rows.some((row) => row.id === source.rowId)) throw new Error('Row not found');
  const [detail] = await rowDetails(read, workspace, prefix, [source.rowId]);
  if (!detail) throw new Error('Access denied');
  owners.add(source.rowId);
  const files = ownedFiles(rowFiles(workspace, source.viewId, fields, detail), owners);
  if (detail.has_doc) {
    const documentId = uuidv5('document_id', source.rowId);
    const documentOwners = new Set([...owners, documentId]);
    files.push(...(await documentFiles(read, workspace, documentId, documentOwners)).files);
  }
  return files;
}

export async function explorerSourcePath(read: Read, workspace: string, source: FileSource, id: string): Promise<string> {
  const file = (await sourceFiles(read, workspace, source)).find((item) => item.id === id);
  if (!file?.path) throw new Error('File unavailable');
  return file.path;
}
