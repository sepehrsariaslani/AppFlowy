import 'package:appflowy/plugins/document/application/document_data_pb_extension.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/synced_block/synced_block_source_snapshot.dart';
import 'package:appflowy_backend/protobuf/flowy-document/protobuf.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('independent snapshot drops runtime bindings and preserves formatted text', () {
    final source = paragraphNode(
      delta: Delta()..insert('متن', attributes: {'bold': true}),
    )..externalValues = const ExternalValues(
        externalId: 'original-text', externalType: 'text',
      );
    final copy = independentSyncedSnapshot(source)!;
    expect(copy.id, isNot(source.id));
    expect(copy.externalValues, isNull);
    expect(copy.delta!.toJson(), source.delta!.toJson());
    expect(copy.delta!.toPlainText(), 'متن');
  });

  DocumentDataPB data() => DocumentDataPB(
    pageId: 'root',
    blocks: {
      'root': BlockPB(id: 'root', ty: 'page', data: '{}', childrenId: 'root-children'),
      'source': BlockPB(id: 'source', ty: ParagraphBlockKeys.type,
          parentId: 'root', childrenId: 'source-children',
          data: '{"delta":[{"insert":"hello"}]}',),
    },
    meta: MetaPB(childrenMap: {
      'root-children': ChildrenPB(children: ['source']),
      'source-children': ChildrenPB(),
    },),
  );

  test('reads a connected source, rejects a detached or corrupt tree', () {
    final document = data();
    expect(buildSyncedSourceSnapshot(document, 'source')?.delta?.toPlainText(), 'hello');
    document.meta.childrenMap['root-children']!.children.clear();
    expect(buildSyncedSourceSnapshot(document, 'source'), isNull);
    document.meta.childrenMap['root-children']!.children.add('source');
    document.meta.childrenMap['source-children']!.children.add('missing');
    expect(buildSyncedSourceSnapshot(document, 'source'), isNull);
  });

  test('rejects a cycle instead of recursively decoding it', () {
    final document = data();
    document.meta.childrenMap['source-children']!.children.add('source');
    expect(buildSyncedSourceSnapshot(document, 'source'), isNull);
  });

  test('rejects a missing external text payload rather than copying blank text', () {
    final document = data();
    document.blocks['source']!
      ..externalId = 'missing-text'
      ..externalType = 'text';
    expect(buildSyncedSourceSnapshot(document, 'source'), isNull);
  });

  test('rejects unsupported snapshot and invalid data', () {
    expect(decodeSyncedSnapshot('{"type":"unknown"}'), isNull);
    expect(decodeSyncedSnapshot('{"type":"paragraph","data":[]}'), isNull);
    expect(decodeSyncedSnapshot('not json'), isNull);
  });
}
