import { createHash } from 'node:crypto';

const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const safeSegment = /^[A-Za-z0-9._~=-]{1,255}$/;

function safeValue(value) {
  return typeof value === 'string' && safeSegment.test(value) && !value.includes('..') && !value.includes('hambaft-explorer-');
}

function decodedSegments(pathname) {
  try {
    return pathname.split('/').slice(1).map((part) => decodeURIComponent(part));
  } catch {
    return null;
  }
}

export function parseFileStorageRoute(pathname) {
  const parts = decodedSegments(pathname);
  if (!parts || parts[0] !== 'api' || parts[1] !== 'file_storage') return null;

  const workspaceId = parts[2];
  if (!uuidShape.test(workspaceId ?? '')) return null;
  const route = (kind, fields = {}) => ({ kind, workspaceId, ...fields });
  const base = parts.slice(3);

  if (base[0] === 'v1' && base[1] === 'blob' && base.length === 3 && safeValue(base[2])) {
    return route('blob-upload', { parentDir: base[2] });
  }
  if (base[0] === 'v1' && base[1] === 'blob' && base.length === 4 && safeValue(base[2]) && safeValue(base[3])) {
    return route('blob-read', { parentDir: base[2], fileId: base[3] });
  }
  if (base[0] === 'public' && base[1] === 'v1' && base[2] === 'blob' && base.length === 5 && safeValue(base[3]) && safeValue(base[4])) {
    return route('public-blob-read', { parentDir: base[3], fileId: base[4] });
  }
  if (base[0] === 'v1' && base[1] === 'metadata' && base.length === 4 && safeValue(base[2]) && safeValue(base[3])) {
    return route('metadata', { parentDir: base[2], fileId: base[3] });
  }
  if (base[0] === 'blob' && base.length === 2 && safeValue(base[1])) {
    return route('legacy-blob', { fileId: base[1] });
  }
  if (base[0] === 'metadata' && base.length === 2 && safeValue(base[1])) {
    return route('legacy-metadata', { fileId: base[1] });
  }
  if (base.length === 1 && base[0] === 'usage') return route('usage');
  if (base.length === 1 && base[0] === 'blobs') return route('blobs');
  if (base.length === 1 && base[0] === 'create_upload') return route('create-upload');
  if (base.length === 1 && base[0] === 'complete_upload') return route('complete-upload');
  if (base[0] === 'upload_part' && base.length === 5 && safeValue(base[1]) && safeValue(base[2]) && uuidShape.test(base[3]) && /^[1-9][0-9]{0,4}$/.test(base[4])) {
    return route('upload-part', { parentDir: base[1], fileId: base[2], uploadId: base[3], partNumber: Number(base[4]) });
  }
  if (base[0] === 'upload_parts' && base.length === 4 && safeValue(base[1]) && safeValue(base[2]) && uuidShape.test(base[3])) {
    return route('upload-parts', { parentDir: base[1], fileId: base[2], uploadId: base[3] });
  }
  if (base[0] === 'upload' && base.length === 4 && safeValue(base[1]) && safeValue(base[2]) && uuidShape.test(base[3])) {
    return route('abort-upload', { parentDir: base[1], fileId: base[2], uploadId: base[3] });
  }
  return null;
}

export function fileIdForContent(content) {
  return createHash('sha256').update(content).digest('base64url');
}

export function validFileId(value) {
  return safeValue(value);
}

export function validParentDir(value) {
  return safeValue(value);
}

export function validFileType(value) {
  return typeof value === 'string' && value.length <= 255 && /^[A-Za-z0-9][A-Za-z0-9.+-]{0,126}\/[A-Za-z0-9][A-Za-z0-9.+-]{0,126}(?:;[\x20-\x7e]{0,128})?$/.test(value);
}

export function fileMetadata(row) {
  return {
    workspace_id: row.workspace_id,
    file_id: row.file_id,
    file_type: row.file_type,
    file_size: Number(row.file_size),
    modified_at: row.modified_at,
  };
}

export function validMultipartParts(parts) {
  if (!Array.isArray(parts) || parts.length < 1 || parts.length > 10_000) return false;
  return parts.every((part) => Number.isInteger(part?.part_number) && part.part_number > 0 && part.part_number <= 10_000 && typeof part.e_tag === 'string' && part.e_tag.length > 0 && part.e_tag.length <= 128);
}
