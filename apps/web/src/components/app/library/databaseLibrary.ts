import type { WorkspaceDatabaseWithViews } from '@/application/services/services.type';
import type { View } from '@/application/types';
import { getDatabaseContainerView, getDatabasePrimaryView } from '@/application/services/js-services/workspace-database-catalog';

export type LibraryProperty = { id: string; name: string; value: string };
export type LibraryDetails = { version: 1; owner: string; status: string; description: string; properties: LibraryProperty[] };

export function emptyLibraryDetails(): LibraryDetails {
  return { version: 1, owner: '', status: '', description: '', properties: [] };
}

/** Do not reinterpret a future schema or malformed values as editable data. */
export function readLibraryDetails(view: Pick<View, 'extra'>): LibraryDetails | null {
  const raw = view.extra?.hambaft_library;
  if (raw === undefined || raw === null) return emptyLibraryDetails();
  if (typeof raw !== 'object' || Array.isArray(raw)) return null;
  const data = raw as Record<string, unknown>;
  if (Object.keys(data).some((key) => !['version', 'owner', 'status', 'description', 'properties'].includes(key))) return null;
  if (data.version !== 1 || typeof data.owner !== 'string' || typeof data.status !== 'string' ||
      typeof data.description !== 'string' || !Array.isArray(data.properties) || data.properties.length > 30) return null;
  const seen = new Set<string>();
  const properties: LibraryProperty[] = [];
  for (const prop of data.properties) {
    if (!prop || typeof prop !== 'object' || Array.isArray(prop)) return null;
    const item = prop as Record<string, unknown>;
    if (Object.keys(item).some((key) => !['id', 'name', 'value'].includes(key))) return null;
    if (typeof item.id !== 'string' || !item.id || seen.has(item.id) || typeof item.name !== 'string' ||
        typeof item.value !== 'string' || item.name.length > 80 || item.value.length > 500) return null;
    seen.add(item.id);
    properties.push({ id: item.id, name: item.name, value: item.value });
  }
  if (data.owner.length > 120 || data.status.length > 120 || data.description.length > 500) return null;
  return { version: 1, owner: data.owner, status: data.status, description: data.description, properties };
}

export type LibraryDatabase = { databaseId: string; viewId: string; viewIds: string[] };

/** The catalog is access-filtered by the server; list each underlying database once. */
export function libraryDatabaseEntries(databases: WorkspaceDatabaseWithViews[]): LibraryDatabase[] {
  const seen = new Set<string>();
  return databases.flatMap((database) => {
    if (!database.database_id || seen.has(database.database_id)) return [];
    const container = getDatabaseContainerView(database);
    const primary = getDatabasePrimaryView(database) ?? database.views.find((view) => !view.is_container && !view.dashboard_owner);
    const view = container ?? primary;
    if (!view || view.dashboard_owner) return [];
    seen.add(database.database_id);
    return [{ databaseId: database.database_id, viewId: view.view_id, viewIds: database.views.map((item) => item.view_id) }];
  });
}
