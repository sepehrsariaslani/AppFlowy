@TestOn('vm')
library;

import 'dart:io';

import 'package:appflowy/plugins/document/presentation/editor_plugins/synced_block/synced_block_snapshot_cache.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late Directory root;

  setUp(() async {
    root = await Directory.systemTemp.createTemp('p09-snapshot-test-');
  });

  tearDown(() async {
    await root.delete(recursive: true);
  });

  SyncedSnapshotCacheScope scope({
    String user = 'local-user',
    String workspace = 'local-workspace',
    String page = 'page',
    String block = 'block',
  }) => (
        userFolder: root.path,
        userId: user,
        workspaceId: workspace,
        pageId: page,
        blockId: block,
      );

  test('round trips a snapshot without preserving original node identity', () async {
    final original = paragraphNode(text: 'آخرین نسخه');
    await writeSyncedSnapshotCache(scope(), original, canCommit: () async => true);
    final restored = await readSyncedSnapshotCache(scope());
    expect(restored?.delta?.toPlainText(), 'آخرین نسخه');
    expect(restored?.id, isNot(original.id));
    expect(await readSyncedSnapshotCache(scope(user: 'other')), isNull);
    expect(await readSyncedSnapshotCache(scope(workspace: 'other')), isNull);
    expect(await readSyncedSnapshotCache(scope(page: 'other')), isNull);
    expect(await readSyncedSnapshotCache(scope(block: 'other')), isNull);
  });

  test('a revoked commit cannot replace the last valid snapshot', () async {
    await writeSyncedSnapshotCache(
      scope(), paragraphNode(text: 'first'), canCommit: () async => true,
    );
    var checks = 0;
    await writeSyncedSnapshotCache(
      scope(), paragraphNode(text: 'late'), canCommit: () async => ++checks < 3,
    );
    expect((await readSyncedSnapshotCache(scope()))?.delta?.toPlainText(), 'first');
  });

  test('rejects unsafe path segments and oversized content', () async {
    await writeSyncedSnapshotCache(
      scope(block: '../outside'), paragraphNode(text: 'data'),
      canCommit: () async => true,
    );
    expect(await readSyncedSnapshotCache(scope(block: '../outside')), isNull);
    await writeSyncedSnapshotCache(
      scope(), paragraphNode(text: List.filled(600 * 1024, 'x').join()),
      canCommit: () async => true,
    );
    expect(await readSyncedSnapshotCache(scope()), isNull);
  });
}
