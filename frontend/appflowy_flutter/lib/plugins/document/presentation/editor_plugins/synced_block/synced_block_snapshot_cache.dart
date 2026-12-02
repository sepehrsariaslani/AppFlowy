import 'package:appflowy_editor/appflowy_editor.dart';

import 'synced_block_source_snapshot.dart';
import 'synced_block_snapshot_cache_stub.dart'
    if (dart.library.io) 'synced_block_snapshot_cache_io.dart' as storage;

typedef SyncedSnapshotCacheScope = ({
  String userFolder,
  String userId,
  String workspaceId,
  String pageId,
  String blockId,
});

Future<Node?> readSyncedSnapshotCache(SyncedSnapshotCacheScope scope) async {
  try {
    final encoded = await storage.readSnapshot(scope);
    return encoded == null ? null : decodeSyncedSnapshot(encoded);
  } catch (_) {
    return null;
  }
}

Future<void> writeSyncedSnapshotCache(
  SyncedSnapshotCacheScope scope,
  Node snapshot, {
  required Future<bool> Function() canCommit,
}) async {
  try {
    final encoded = encodeSyncedSnapshot(snapshot);
    if (encoded != null && await canCommit()) {
      await storage.writeSnapshot(scope, encoded, canCommit);
    }
  } catch (_) {
    // The cache is optional; a storage failure never alters the document.
  }
}
