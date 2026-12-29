import assert from 'node:assert/strict';
import test from 'node:test';

import { fileIdForContent, fileMetadata, parseFileStorageRoute, validFileType, validMultipartParts } from './file-storage.js';

const workspaceId = '123e4567-e89b-12d3-a456-426614174000';
const uploadId = '123e4567-e89b-12d3-a456-426614174001';

test('parses the browser upload, blob, metadata, and multipart routes', () => {
  assert.deepEqual(parseFileStorageRoute(`/api/file_storage/${workspaceId}/v1/blob/view-1`), {
    kind: 'blob-upload', workspaceId, parentDir: 'view-1',
  });
  assert.deepEqual(parseFileStorageRoute(`/api/file_storage/${workspaceId}/v1/blob/view-1/file-1`), {
    kind: 'blob-read', workspaceId, parentDir: 'view-1', fileId: 'file-1',
  });
  assert.equal(parseFileStorageRoute(`/api/file_storage/${workspaceId}/v1/metadata/view-1/file-1`).kind, 'metadata');
  assert.equal(parseFileStorageRoute(`/api/file_storage/${workspaceId}/create_upload`).kind, 'create-upload');
  assert.deepEqual(parseFileStorageRoute(`/api/file_storage/${workspaceId}/upload_part/view-1/file-1/${uploadId}/2`), {
    kind: 'upload-part', workspaceId, parentDir: 'view-1', fileId: 'file-1', uploadId, partNumber: 2,
  });
  assert.equal(parseFileStorageRoute(`/api/file_storage/${workspaceId}/upload_parts/view-1/file-1/${uploadId}`).kind, 'upload-parts');
  assert.equal(parseFileStorageRoute(`/api/file_storage/${workspaceId}/upload/view-1/file-1/${uploadId}`).kind, 'abort-upload');
  assert.equal(parseFileStorageRoute(`/api/file_storage/${workspaceId}/complete_upload`).kind, 'complete-upload');
});

test('rejects file-storage route traversal and malformed identifiers', () => {
  assert.equal(parseFileStorageRoute(`/api/file_storage/${workspaceId}/v1/blob/%2e%2e/file`), null);
  assert.equal(parseFileStorageRoute(`/api/file_storage/${workspaceId}/v1/blob/view%2Fsecret/file`), null);
  assert.equal(parseFileStorageRoute('/api/file_storage/not-a-workspace/v1/blob/view/file'), null);
  assert.equal(parseFileStorageRoute(`/api/file_storage/${workspaceId}/upload_part/view/file/${uploadId}/0`), null);
  assert.equal(parseFileStorageRoute(`/api/file_storage/${workspaceId}/v1/blob/hambaft-explorer-private`), null);
});

test('generates stable URL-safe content identifiers and validates metadata', () => {
  assert.equal(fileIdForContent(Buffer.from('same file')), fileIdForContent(Buffer.from('same file')));
  assert.match(fileIdForContent(Buffer.from('same file')), /^[A-Za-z0-9_-]+$/);
  assert.equal(validFileType('image/png'), true);
  assert.equal(validFileType('text/plain; charset=utf-8'), true);
  assert.equal(validFileType('image/png\r\nX-Test: bad'), false);
  assert.equal(validMultipartParts([{ part_number: 1, e_tag: 'abc' }]), true);
  assert.equal(validMultipartParts([{ part_number: 0, e_tag: 'abc' }]), false);
  assert.equal(fileMetadata({ workspace_id: workspaceId, file_id: 'file', file_type: 'image/png', file_size: '4', modified_at: '2026-12-29T00:00:00.000Z' }).file_size, 4);
});
