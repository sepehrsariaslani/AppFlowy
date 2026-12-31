import { agentApi } from '@/components/app/agents/api';

import { encodeDatabasePrintTemplate } from './database-print-templates';
import type { DatabasePrintTemplate, DatabasePrintTemplateRecord } from './database-print-templates';

export type RemoteDatabasePrintTemplate = DatabasePrintTemplateRecord & { revision: number };

function collectionPath(databaseId: string): string {
  return `workers/print-templates/${encodeURIComponent(databaseId)}`;
}

function itemPath(databaseId: string, templateId: string): string {
  return `${collectionPath(databaseId)}/${encodeURIComponent(templateId)}`;
}

export function mergeDatabasePrintTemplateRecords(
  local: (DatabasePrintTemplate & { revision?: number })[],
  remote: RemoteDatabasePrintTemplate[]
): DatabasePrintTemplateRecord[] {
  const remoteIds = new Set(remote.map((item) => item.id));
  const merged = new Map<string, DatabasePrintTemplateRecord>(
    local.filter((item) => item.revision === undefined || remoteIds.has(item.id)).map((item) => [item.id, item])
  );

  for (const item of remote) {
    const cached = merged.get(item.id);
    const cachedTemplateMatchesRevision = cached?.template && cached.revision === item.revision;

    merged.set(item.id, { ...item, ...(cachedTemplateMatchesRevision ? { template: cached.template } : {}) });
  }

  return [...merged.values()].sort(
    (left, right) => right.updatedAt - left.updatedAt || left.name.localeCompare(right.name)
  );
}

export async function resolveDatabasePrintTemplateContent(
  record: DatabasePrintTemplateRecord,
  loadRemote: () => Promise<DatabasePrintTemplate['template'] | undefined>
): Promise<DatabasePrintTemplate['template']> {
  if (record.template) return record.template;
  if (record.revision) {
    const template = await loadRemote();

    if (template) return template;
  }

  throw new Error('print_template_content_missing');
}

export async function listRemoteDatabasePrintTemplates(workspaceId: string, databaseId: string) {
  return agentApi<RemoteDatabasePrintTemplate[]>(workspaceId, collectionPath(databaseId));
}

export async function getRemoteDatabasePrintTemplate(workspaceId: string, databaseId: string, templateId: string) {
  return agentApi<RemoteDatabasePrintTemplate & { template: DatabasePrintTemplate['template'] }>(
    workspaceId,
    itemPath(databaseId, templateId)
  );
}

export async function createRemoteDatabasePrintTemplate(
  workspaceId: string,
  databaseId: string,
  item: DatabasePrintTemplate
) {
  return agentApi<RemoteDatabasePrintTemplate>(workspaceId, collectionPath(databaseId), 'POST', {
    id: item.id,
    name: item.name,
    template: encodeDatabasePrintTemplate(item.template),
  });
}

export async function updateRemoteDatabasePrintTemplate(
  workspaceId: string,
  databaseId: string,
  item: DatabasePrintTemplate,
  expectedRevision: number
) {
  return agentApi<RemoteDatabasePrintTemplate>(workspaceId, itemPath(databaseId, item.id), 'PUT', {
    expectedRevision,
    name: item.name,
    template: encodeDatabasePrintTemplate(item.template),
  });
}

export async function deleteRemoteDatabasePrintTemplate(
  workspaceId: string,
  databaseId: string,
  templateId: string,
  expectedRevision: number
) {
  return agentApi<{ id: string; deleted: true }>(workspaceId, itemPath(databaseId, templateId), 'DELETE', {
    expectedRevision,
    confirm: true,
  });
}
