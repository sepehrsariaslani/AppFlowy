import type { ExplorerItem } from '../contracts';

export type ViewMode = 'columns' | 'grid' | 'list' | 'gallery';
export type ExplorerTab = 'files' | 'favorites' | 'trash';
export type SortMode = 'name' | 'modified' | 'size';

export function formatSize(bytes: number, language: string, units: string[]): string {
  const power = bytes > 0 ? Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1) : 0;
  return new Intl.NumberFormat(language, { maximumFractionDigits: power ? 1 : 0 }).format(bytes / 1024 ** power)
    + ' ' + units[power];
}

export function itemPath(items: ExplorerItem[], id: string): string[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const path: string[] = [];
  const seen = new Set<string>();
  let current = byId.get(id);
  while (current && !seen.has(current.id)) {
    path.unshift(current.id);
    seen.add(current.id);
    current = current.parent_id ? byId.get(current.parent_id) : undefined;
  }
  return path;
}

export function validPath(items: ExplorerItem[], path: string[]): string[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const valid: string[] = [];
  let parent: string | null = null;
  for (const id of path) {
    const item = byId.get(id);
    if (!item || item.trashed_at || item.parent_id !== parent) break;
    valid.push(id);
    if (item.mime_type !== null) break;
    parent = id;
  }
  return valid;
}

export function folderColumns(items: ExplorerItem[], path: string[]): (string | null)[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const columns: (string | null)[] = [null];
  let parent: string | null = null;
  for (const id of path) {
    const item = byId.get(id);
    if (!item || item.parent_id !== parent || item.mime_type !== null || item.trashed_at) break;
    columns.push(id);
    parent = id;
  }
  return columns;
}

export function destinationFolders(items: ExplorerItem[], selectedId: string): ExplorerItem[] {
  const children = new Map<string, string[]>();
  for (const item of items) {
    if (item.parent_id) children.set(item.parent_id, [...(children.get(item.parent_id) ?? []), item.id]);
  }
  const excluded = new Set([selectedId]);
  const pending = [selectedId];
  while (pending.length) {
    for (const id of children.get(pending.pop()!) ?? []) {
      if (!excluded.has(id)) { excluded.add(id); pending.push(id); }
    }
  }
  return items.filter((item) => item.mime_type === null && !item.trashed_at && !excluded.has(item.id));
}

export function folderLabels(items: ExplorerItem[]): Map<string, string> {
  const byId = new Map(items.map((item) => [item.id, item]));
  const labels = new Map<string, string>();
  for (const item of items) {
    if (item.mime_type !== null || item.trashed_at) continue;
    const names: string[] = [];
    const seen = new Set<string>();
    let current: ExplorerItem | undefined = item;
    while (current && !seen.has(current.id)) {
      names.unshift(current.name);
      seen.add(current.id);
      current = current.parent_id ? byId.get(current.parent_id) : undefined;
    }
    labels.set(item.id, names.join(' / '));
  }
  return labels;
}

export function matchesSearch(item: ExplorerItem, search: string): boolean {
  const normalize = (s: string) => s.normalize('NFKC').toLocaleLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').trim();
  const needle = normalize(search);
  return !needle || [item.name, ...item.tags].some((value) => normalize(value).includes(needle));
}

export function sortItems(items: ExplorerItem[], sort: SortMode, language: string, group: boolean): ExplorerItem[] {
  const collator = new Intl.Collator(language, { numeric: true, sensitivity: 'base' });
  return [...items].sort((a, b) => {
    const folderOrder = Number(a.mime_type !== null) - Number(b.mime_type !== null);
    if (folderOrder) return folderOrder;
    if (group && a.mime_type !== b.mime_type) return collator.compare(a.mime_type ?? '', b.mime_type ?? '');
    if (sort === 'modified') return Date.parse(b.updated_at) - Date.parse(a.updated_at) || collator.compare(a.name, b.name);
    if (sort === 'size') return b.size - a.size || collator.compare(a.name, b.name);
    return collator.compare(a.name, b.name);
  });
}

export function previewKind(mime: string | null): 'image' | 'audio' | 'video' | 'pdf' | 'text' | null {
  if (!mime) return null;
  if (['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'].includes(mime)) return 'image';
  if (['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4', 'audio/webm'].includes(mime)) return 'audio';
  if (['video/mp4', 'video/webm', 'video/ogg'].includes(mime)) return 'video';
  if (mime === 'application/pdf') return 'pdf';
  if (mime.startsWith('text/') || ['application/json', 'application/xml'].includes(mime)) return 'text';
  return null;
}
