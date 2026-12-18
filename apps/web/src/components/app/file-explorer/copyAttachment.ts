import { fetchFile } from '@/utils/download';
import { isAppFlowyFileStorageUrl } from '@/utils/file-storage-url';

import { runExplorerOperation } from './fileExplorerApi';

const MAX_BYTES = 25 * 1024 * 1024;

/** Copies an accessible stored attachment into the current user's file library. */
export async function copyAttachmentToExplorer(workspace: string, url: string, name: string) {
  if (!isAppFlowyFileStorageUrl(url) || !name.trim()) throw new Error('Invalid attachment');
  const response = await fetchFile(url);
  if (!response.ok) throw new Error('Attachment unavailable');
  const length = Number(response.headers.get('content-length'));
  if (length > MAX_BYTES) throw new RangeError('File too large');
  const parts: BlobPart[] = [];
  let size = 0;
  if (response.body) {
    const reader = response.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) {
          await reader.cancel();
          throw new RangeError('File too large');
        }
        parts.push(value.slice().buffer as ArrayBuffer);
      }
    } finally { reader.releaseLock(); }
  } else {
    const blob = await response.blob();
    if (blob.size > MAX_BYTES) throw new RangeError('File too large');
    parts.push(blob);
  }
  const mime = response.headers.get('content-type')?.split(';', 1)[0].trim() || 'application/octet-stream';
  const file = new File(parts, name, { type: mime });
  await runExplorerOperation(workspace, { op: 'upload', file, parent_id: null });
}
