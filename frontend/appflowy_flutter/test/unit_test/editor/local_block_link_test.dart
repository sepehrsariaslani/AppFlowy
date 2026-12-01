import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/local_block_link.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('LocalBlockLink', () {
    test('round trips workspace, page, and block IDs', () {
      const link =
          'appflowy-local:/workspace/workspace-1/page/page-2?blockId=block-3';

      expect(
        LocalBlockLink.build(
          workspaceId: 'workspace-1',
          pageId: 'page-2',
          blockId: 'block-3',
        ),
        link,
      );

      final parsed = LocalBlockLink.tryParse(link);
      expect(parsed?.workspaceId, 'workspace-1');
      expect(parsed?.pageId, 'page-2');
      expect(parsed?.blockId, 'block-3');
    });

    test('round trips a page-only link', () {
      final link = LocalBlockLink.build(
        workspaceId: 'workspace-1',
        pageId: 'page-2',
      );

      expect(LocalBlockLink.tryParse(link)?.blockId, isNull);
    });

    test('round trips an explicit synced-block reference', () {
      final link = LocalBlockLink.build(
        workspaceId: 'workspace-1',
        pageId: 'page-2',
        blockId: 'block-3',
        isSyncedBlock: true,
      );

      expect(
        LocalBlockLink.tryParse(link)?.isSyncedBlock,
        isTrue,
      );
      expect(
        LocalBlockLink.tryParse(
          'appflowy-local:/workspace/workspace-1/page/page-2?blockId=block-3',
        )?.isSyncedBlock,
        isFalse,
      );
    });

    test('requires a block identity for synced-block links', () {
      expect(
        () => LocalBlockLink.build(
          workspaceId: 'workspace-1',
          pageId: 'page-2',
          isSyncedBlock: true,
        ),
        throwsArgumentError,
      );
    });

    test('rejects unsupported schemes, paths, and query fields', () {
      expect(
        LocalBlockLink.tryParse(
          'https://appflowy.com/app/workspace-1/page-2',
        ),
        isNull,
      );
      expect(
        LocalBlockLink.tryParse(
          'appflowy-local:/workspace/workspace-1/page/page-2?blockId=a&blockId=b',
        ),
        isNull,
      );
      expect(
        LocalBlockLink.tryParse(
          'appflowy-local:/workspace/workspace-1/page/page-2?other=value',
        ),
        isNull,
      );
      expect(
        LocalBlockLink.tryParse(
          'appflowy-local:/workspace/workspace-1/page/page-2?sync=1',
        ),
        isNull,
      );
      expect(
        LocalBlockLink.tryParse(
          'appflowy-local:/workspace/workspace-1/page/page-2?blockId=block-3&sync=2',
        ),
        isNull,
      );
      expect(
        LocalBlockLink.tryParse(
          'appflowy-local:/workspace/workspace-1/page/page-2/extra',
        ),
        isNull,
      );
    });

    test('rejects malformed UTF-8 in path or query without throwing', () {
      expect(
        LocalBlockLink.tryParse('appflowy-local:/workspace/%FF/page/page-2'),
        isNull,
      );
      expect(
        LocalBlockLink.tryParse(
          'appflowy-local:/workspace/workspace-1/page/page-2?blockId=%FF',
        ),
        isNull,
      );
    });
  });
}
