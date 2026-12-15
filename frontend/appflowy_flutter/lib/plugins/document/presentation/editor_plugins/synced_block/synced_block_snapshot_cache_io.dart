import 'dart:convert';
import 'dart:io';

import 'package:path/path.dart' as p;

import 'synced_block_snapshot_cache_scope.dart';

// Cache is deliberately separate from document/collab storage.
const _maxBytes = 600 * 1024;
const _maxEntriesPerPage = 256;
final _safeSegment = RegExp(r'^[A-Za-z0-9_-]{1,128}$');

File? _file(SyncedSnapshotCacheScope scope) {
  if (!p.isAbsolute(scope.userFolder) ||
      ![scope.userId, scope.workspaceId, scope.pageId, scope.blockId]
          .every(_safeSegment.hasMatch)) {
    return null;
  }
  return File(
    p.join(
      scope.userFolder,
      'p09-snapshot-cache-v1',
      scope.userId,
      scope.workspaceId,
      scope.pageId,
      '${scope.blockId}.json',
    ),
  );
}

Map<String, dynamic> _identity(SyncedSnapshotCacheScope scope) => {
  'version': 1,
  'user': scope.userId,
  'workspace': scope.workspaceId,
  'page': scope.pageId,
  'block': scope.blockId,
};

Future<String?> readSnapshot(SyncedSnapshotCacheScope scope) async {
  final file = _file(scope);
  if (file == null || !await file.exists() ||
      await file.length() > _maxBytes) {
    return null;
  }
  final bytes = <int>[];
  await for (final chunk in file.openRead()) {
    if (bytes.length + chunk.length > _maxBytes) return null;
    bytes.addAll(chunk);
  }
  final decoded = jsonDecode(utf8.decode(bytes));
  if (decoded is! Map ||
      !_identity(scope).entries.every(
        (entry) => decoded[entry.key] == entry.value,
      )) {
    return null;
  }
  final snapshot = decoded['snapshot'];
  return snapshot is String ? snapshot : null;
}

Future<void> writeSnapshot(
  SyncedSnapshotCacheScope scope,
  String encoded,
  Future<bool> Function() canCommit,
) async {
  final file = _file(scope);
  if (file == null || !await canCommit()) return;
  final bytes = utf8.encode(jsonEncode({..._identity(scope), 'snapshot': encoded}));
  if (bytes.length > _maxBytes) return;
  final directory = file.parent;
  await directory.create(recursive: true);
  if (!await file.exists()) {
    var count = 0;
    await for (final entry in directory.list(followLinks: false)) {
      if (entry is File && entry.path.endsWith('.json') &&
          ++count >= _maxEntriesPerPage) {
        return;
      }
    }
  }
  final temp = await directory.createTemp('.pending-');
  try {
    final candidate = File(p.join(temp.path, 'snapshot'));
    await candidate.writeAsBytes(bytes, flush: true);
    if (await canCommit()) await candidate.rename(file.path);
  } finally {
    if (await temp.exists()) await temp.delete(recursive: true);
  }
}
