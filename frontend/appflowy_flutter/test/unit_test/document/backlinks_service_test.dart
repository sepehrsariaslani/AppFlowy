import 'package:appflowy/plugins/document/application/backlinks_service.dart';
import 'package:appflowy_backend/protobuf/flowy-document/entities.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const scope = (workspaceId: 'local', userId: 'user');
  ViewPB page(String id) => ViewPB(id: id, name: id, layout: ViewLayoutPB.Document);
  DocumentDataPB document(String id) => DocumentDataPB(pageId: id)
    ..blocks['mirror'] = BlockPB(
      id: 'mirror',
      ty: 'synced_block_reference',
      data: '{"workspace_id":"local","source_page_id":"target","source_block_id":"block"}',
    );

  test('counts only same-workspace synced references', () {
    final data = document('source');
    data.blocks['foreign'] = BlockPB(
      id: 'foreign',
      ty: 'synced_block_reference',
      data: '{"workspace_id":"other","source_page_id":"target","source_block_id":"block"}',
    );
    data.blocks['invalid'] = BlockPB(
      id: 'invalid',
      ty: 'synced_block_reference',
      data: '{"workspace_id":"local","source_page_id":"target","source_block_id":""}',
    );
    expect(BacklinksService.countReferencingBlocks(
      data, 'target', workspaceId: 'local',
    ), 1,
    );
  });

  test('returns a readable source with an independent document root ID', () async {
    final service = BacklinksService(
      readScope: () async => scope,
      readViews: () async => [page('target'), page('source')],
      canReadPage: (_) async => true,
      readDocument: (_) async => document('root-block-id'),
    );
    final result = await service.findForPage(targetViewId: 'target');
    expect(result.references.single.view.id, 'source');
    expect(result.references.single.blockCount, 1);
    expect(result.scope, scope);
  });

  test('does not read denied pages or publish revoked pages', () async {
    final reads = <String>[];
    final access = <String>{'target', 'allowed'};
    final service = BacklinksService(
      readScope: () async => scope,
      readViews: () async => [page('target'), page('denied'), page('allowed')],
      canReadPage: (id) async => access.contains(id),
      readDocument: (id) async {
        reads.add(id);
        access.remove(id);
        return document(id);
      },
    );
    final result = await service.findForPage(targetViewId: 'target');
    expect(reads, ['allowed']);
    expect(result.references, isEmpty);
    expect(result.unavailableCount, 2);
  });

  test('rejects a workspace switch during document read', () async {
    BacklinkScope currentScope = scope;
    final service = BacklinksService(
      readScope: () async => currentScope,
      readViews: () async => [page('target'), page('source')],
      canReadPage: (_) async => true,
      readDocument: (id) async {
        currentScope = (workspaceId: 'other', userId: 'user');
        return document(id);
      },
    );
    await expectLater(
      service.findForPage(targetViewId: 'target'),
      throwsStateError,
    );
  });

  test('refresh rejects a different account before enumerating pages', () async {
    var enumerated = false;
    final service = BacklinksService(
      readScope: () async => (workspaceId: 'local', userId: 'other'),
      readViews: () async { enumerated = true; return [page('target')]; },
      canReadPage: (_) async => true,
    );
    await expectLater(service.findForPage(targetViewId: 'target',
        expectedScope: scope,
      ),
      throwsStateError,
    );
    expect(enumerated, isFalse);
  });

  test('incremental cache rereads only changed document and expires', () async {
    var now = DateTime(2026, 12, 3);
    final cache = BacklinkCountCache(now: () => now);
    final reads = <String>[];
    final service = BacklinksService(
      readScope: () async => scope,
      readViews: () async => [page('target'), page('a'), page('b')],
      canReadPage: (_) async => true,
      readDocument: (id) async { reads.add(id); return document(id); },
    );
    Future<BacklinkScanResult> scan() =>
        service.findForPage(targetViewId: 'target', cache: cache);
    expect((await scan()).references.length, 2);
    expect(reads.toSet(), {'a', 'b'});
    reads.clear();
    cache.invalidate('a');
    expect((await scan()).references.length, 2);
    expect(reads, ['a']);
    reads.clear();
    now = now.add(const Duration(seconds: 16));
    await scan();
    expect(reads.toSet(), {'a', 'b'});
  });

  test('cached counts never bypass a new access denial', () async {
    final cache = BacklinkCountCache();
    var allowed = true;
    final service = BacklinksService(
      readScope: () async => scope,
      readViews: () async => [page('target'), page('source')],
      canReadPage: (id) async => id != 'source' || allowed,
      readDocument: (_) async => document('root'),
    );
    expect((await service.findForPage(targetViewId: 'target', cache: cache))
        .references.length, 1,
    );
    allowed = false;
    expect((await service.findForPage(targetViewId: 'target', cache: cache))
        .references, isEmpty,
    );
  });

  test('navigation rechecks membership and the actual referencing document', () async {
    var views = [page('target'), page('source')];
    var source = document('root');
    final service = BacklinksService(
      readScope: () async => scope,
      readViews: () async => views,
      canReadPage: (_) async => true,
      readDocument: (_) async => source,
    );
    Future<bool> open() => service.canOpenReference(
      scope: scope, targetViewId: 'target', referenceViewId: 'source',
    );
    expect(await open(), isTrue);
    source = DocumentDataPB(pageId: 'root');
    expect(await open(), isFalse);
    source = document('root');
    views = [page('target')];
    expect(await open(), isFalse);
    views = [page('target'), page('source'), page('source')];
    expect(await open(), isFalse);
  });

  test('navigation rejects removal during fresh document read', () async {
    var views = [page('target'), page('source')];
    final service = BacklinksService(
      readScope: () async => scope,
      readViews: () async => views,
      canReadPage: (_) async => true,
      readDocument: (_) async {
        views = [page('target')];
        return document('root');
      },
    );
    expect(await service.canOpenReference(
      scope: scope, targetViewId: 'target', referenceViewId: 'source',
    ), isFalse,
    );
  });

  test('rejects nonlocal context before reading pages', () async {
    final service = BacklinksService(
      readScope: () async => null,
      readViews: () async => throw StateError('must not enumerate'),
      canReadPage: (_) async => true,
    );
    await expectLater(
      service.findForPage(targetViewId: 'target'),
      throwsStateError,
    );
  });
}
