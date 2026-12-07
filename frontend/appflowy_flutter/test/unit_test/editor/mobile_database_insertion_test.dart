import 'dart:convert';
import 'package:appflowy/plugins/document/presentation/editor_plugins/database/mobile_database_insertion.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/database/database_view_block_component.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_test/flutter_test.dart';

EditorState makeState(String text) => EditorState(document: Document(root:
  pageNode(children: [paragraphNode(text: text)]),),);

void main() {
  test('all ten kinds have native backing and seven extras', () {
    expect(MobileDatabaseKind.values.length, 10);
    expect(MobileDatabaseKind.board.layout, ViewLayoutPB.Board);
    expect(MobileDatabaseKind.calendar.layout, ViewLayoutPB.Calendar);
    final extras = MobileDatabaseKind.values.where((kind) => kind.extra != null);
    expect(extras.length, 7);
    for (final kind in extras) {
      expect(kind.layout, ViewLayoutPB.Grid);
      expect(jsonDecode(kind.extra!), isA<Map>());
    }
  });

  test('inserts database before an empty paragraph and keeps cursor', () async {
    final state = makeState('');
    addTearDown(state.dispose);
    final request = MobileDatabaseInsertion.capture(state,
      Selection.collapsed(Position(path: [0])), 'parent',)!;
    await state.apply(request.buildTransaction(ViewPB(id: 'db', layout: ViewLayoutPB.Grid))!);
    expect(state.getNodeAtPath([0])!.type, DatabaseBlockKeys.gridType);
    expect(state.getNodeAtPath([0])!.attributes[DatabaseBlockKeys.viewID], 'db');
    expect(state.getNodeAtPath([1])!.type, ParagraphBlockKeys.type);
    expect(state.selection!.start.path, [1]);
  });

  test('nonempty text survives and linked view gets the source parent', () async {
    final state = makeState('سلام');
    addTearDown(state.dispose);
    final request = MobileDatabaseInsertion.capture(state,
      Selection.collapsed(Position(path: [0])), 'parent',)!;
    await state.apply(request.buildTransaction(
      ViewPB(id: 'linked', layout: ViewLayoutPB.Board), referenceParentId: 'source',
    )!,);
    expect(state.getNodeAtPath([0])!.delta!.toPlainText(), 'سلام');
    expect(state.getNodeAtPath([1])!.attributes[DatabaseBlockKeys.parentID], 'source');
    expect(state.getNodeAtPath([2])!.type, ParagraphBlockKeys.type);
  });

  test('stale or locked insertion cannot create a block', () {
    final state = makeState('');
    addTearDown(state.dispose);
    final request = MobileDatabaseInsertion.capture(state,
      Selection.collapsed(Position(path: [0])), 'parent',)!;
    state.editable = false;
    expect(request.buildTransaction(ViewPB(id: 'db', layout: ViewLayoutPB.Grid)), isNull);
  });
}
