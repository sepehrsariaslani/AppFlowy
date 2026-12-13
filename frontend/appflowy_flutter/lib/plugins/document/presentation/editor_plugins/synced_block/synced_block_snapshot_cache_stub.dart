import 'synced_block_snapshot_cache_scope.dart';

Future<String?> readSnapshot(SyncedSnapshotCacheScope scope) async => null;

Future<void> writeSnapshot(
  SyncedSnapshotCacheScope scope,
  String encoded,
  Future<bool> Function() canCommit,
) async {}
