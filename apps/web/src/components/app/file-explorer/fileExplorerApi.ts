import { executeAPIRequest, executeAPIVoidRequest, getAxios } from '@/application/services/js-services/http/core';
import type { ExplorerItem, ExplorerOperation } from '@/app/file-explorer/contracts';

type ItemPage = { items: ExplorerItem[]; next: string | null };

export async function runExplorerOperation(workspace: string, operation: ExplorerOperation): Promise<unknown> {
  const base = `/api/hambaft-file-explorer/${encodeURIComponent(workspace)}`;
  const options = { timeout: 120_000, skipResponseCache: true, skipTransportRetry: true };
  switch (operation.op) {
    case 'list': {
      const items: ExplorerItem[] = [];
      let after: string | null = null;
      do {
        const page: ItemPage = await executeAPIRequest<ItemPage>(() =>
          getAxios()?.get(`${base}/items`, { ...options, params: after ? { after } : {} }),
        { suppressResponseDataLogging: true });
        if (!Array.isArray(page.items) || (page.next && page.next === after)) throw new Error('Invalid page');
        items.push(...page.items);
        after = page.next;
      } while (after);
      return items;
    }
    case 'folder':
      return executeAPIRequest(() => getAxios()?.post(`${base}/folders`, {
        name: operation.name, parent_id: operation.parent_id,
      }, options), { suppressResponseDataLogging: true });
    case 'upload':
      if (operation.file.size > 25 * 1024 * 1024) throw new RangeError('File too large');
      return executeAPIRequest(() => getAxios()?.post(`${base}/files`, operation.file, {
        ...options,
        params: { name: operation.file.name, ...(operation.parent_id ? { parent_id: operation.parent_id } : {}) },
        headers: { 'Content-Type': operation.file.type || 'application/octet-stream' },
      }), { suppressResponseDataLogging: true });
    case 'update':
      return executeAPIRequest(() => getAxios()?.patch(`${base}/items/${operation.id}`, operation.changes, options),
        { suppressResponseDataLogging: true });
    case 'trash':
    case 'restore':
      return executeAPIVoidRequest(() => getAxios()?.post(`${base}/items/${operation.id}/${operation.op}`, {}, options));
    case 'purge':
      return executeAPIVoidRequest(() => getAxios()?.delete(`${base}/items/${operation.id}`, options));
    case 'content': {
      const client = getAxios();
      if (!client) throw new Error('API unavailable');
      const response = await client.get<Blob>(`${base}/items/${operation.id}/content`, {
        ...options, responseType: 'blob',
      });
      if (!String(response.headers['content-type'] ?? '').startsWith('application/octet-stream')) {
        throw new Error('File unavailable');
      }
      return response.data;
    }
  }
}
