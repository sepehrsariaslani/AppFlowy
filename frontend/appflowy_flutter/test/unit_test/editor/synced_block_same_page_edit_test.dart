import 'package:appflowy/plugins/document/presentation/editor_plugins/synced_block/synced_block_component.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy/plugins/document/application/document_data_pb_extension.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/undo_redo/notion_history.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const workspace = 'local';
  const page = 'page';

  (EditorState, Node, Node) fixture({Node? source}) {
    final original = source ?? paragraphNode(text: 'before');
    final mirror = syncedBlockNode(workspaceId: workspace, pageId: page, blockId: original.id);
    final editor = EditorState(document: Document(
      root: pageNode(children: [original, mirror, paragraphNode(text: 'neighbor')]),
    ),);
    addTearDown(editor.dispose);
    return (editor, original, mirror);
  }

  SamePageSyncedTextEdit? capture(EditorState editor, Node mirror) =>
      SamePageSyncedTextEdit.capture(editor, mirror,
        workspaceId: workspace, documentId: page,);

  test('write-through changes the source only and preserves block identity', () async {
    final (editor, source, mirror) = fixture();
    final edit = capture(editor, mirror)!;
    final result = await edit.apply(editor, 'متن جدید',
        workspaceId: workspace, documentId: page,);
    expect(result, SamePageSyncedEditResult.applied);
    expect(editor.getNodeAtPath([0])?.id, source.id);
    expect(editor.getNodeAtPath([0])?.delta?.toPlainText(), 'متن جدید');
    expect(editor.getNodeAtPath([1])?.id, mirror.id);
    expect(editor.getNodeAtPath([2])?.delta?.toPlainText(), 'neighbor');
  });

  test('undo and redo affect the source, not the mirror identity', () async {
    final (editor, source, mirror) = fixture();
    final edit = capture(editor, mirror)!;
    expect(await edit.apply(editor, 'after', workspaceId: workspace, documentId: page),
        SamePageSyncedEditResult.applied,);
    expect(performEditorHistory(editor, redo: false), isTrue);
    expect(editor.getNodeAtPath([0])?.delta?.toPlainText(), 'before');
    expect(editor.getNodeAtPath([0])?.id, source.id);
    expect(editor.getNodeAtPath([1])?.id, mirror.id);
    expect(performEditorHistory(editor, redo: true), isTrue);
    expect(editor.getNodeAtPath([0])?.delta?.toPlainText(), 'after');
  });

  test('persisted baseline requires the same source and mirror', () async {
    final (editor, source, mirror) = fixture();
    final edit = capture(editor, mirror)!;
    final baseline = DocumentDataPBFromTo.fromDocument(editor.document)!;
    expect(edit.matchesPersistedBase(baseline), isTrue);
    await editor.apply(editor.transaction..replaceText(source, 0, 6, 'changed'));
    final changed = DocumentDataPBFromTo.fromDocument(editor.document)!;
    expect(edit.matchesPersistedBase(changed), isFalse);
    baseline.blocks.remove(mirror.id);
    expect(edit.matchesPersistedBase(baseline), isFalse);
  });

  test('live preview preserves formatting without authorizing write-through', () async {
    final (editor, source, mirror) = fixture(
      source: paragraphNode(delta: Delta()..insert('bold', attributes: {'bold': true})),
    );
    final old = paragraphNode(text: 'old');
    final preview = samePageSyncedPreview(editor, source.id, old);
    expect(preview.stale, isFalse);
    expect(preview.snapshot?.delta?.toJson(), source.delta?.toJson());
    expect(preview.snapshot?.id, isNot(source.id));
    expect(capture(editor, mirror), isNull);
    expect(samePageSyncedPreview(editor, source.id, null).snapshot, isNull);
    await editor.apply(editor.transaction..deleteNode(source));
    final deleted = samePageSyncedPreview(editor, source.id, old);
    expect(deleted.stale, isTrue);
    expect(deleted.snapshot?.delta?.toPlainText(), 'old');
  });

  test('live preview refuses unsupported source instead of stale content', () {
    final (editor, source, _) = fixture(
      source: Node(type: 'unsupported_source', attributes: {}),
    );
    final preview = samePageSyncedPreview(
        editor, source.id, paragraphNode(text: 'old'),);
    expect(preview.snapshot, isNull);
    expect(preview.stale, isTrue);
  });

  test('same-page unlink refuses stale persisted content and keeps mirror', () async {
    final (editor, source, mirror) = fixture();
    final old = paragraphNode(text: 'before');
    await editor.apply(editor.transaction..replaceText(source, 0, 6, 'changed'));
    expect(samePageSyncedUnlinkSnapshot(editor, source.id,
        persisted: old, persistedMissing: false, fallback: old,), isNull,);
    expect(editor.getNodeAtPath([1])?.id, mirror.id);
    final fresh = paragraphNode(text: 'changed');
    final snapshot = samePageSyncedUnlinkSnapshot(editor, source.id,
        persisted: fresh, persistedMissing: false, fallback: old,);
    expect(snapshot?.delta?.toPlainText(), 'changed');
    expect(await unlinkSyncedBlockReference(editor, mirror, snapshot!), isTrue);
    expect(editor.getNodeAtPath([0])?.id, source.id);
    expect(editor.getNodeAtPath([1])?.delta?.toPlainText(), 'changed');
    expect(editor.getNodeAtPath([1])?.id, isNot(source.id));
  });

  test('same-page unlink requires confirmed deletion to use fallback', () async {
    final (editor, source, mirror) = fixture();
    final saved = paragraphNode(text: 'before');
    expect(samePageSyncedUnlinkSnapshot(editor, source.id,
        persisted: null, persistedMissing: true, fallback: saved,), isNull,);
    await editor.apply(editor.transaction..deleteNode(source));
    expect(samePageSyncedUnlinkSnapshot(editor, source.id,
        persisted: null, persistedMissing: false, fallback: saved,), isNull,);
    final snapshot = samePageSyncedUnlinkSnapshot(editor, source.id,
        persisted: null, persistedMissing: true, fallback: saved,);
    expect(snapshot?.delta?.toPlainText(), 'before');
    expect(editor.getNodeAtPath([0])?.id, mirror.id);
  });

  test('rejects stale draft after source content changes', () async {
    final (editor, source, mirror) = fixture();
    final edit = capture(editor, mirror)!;
    await editor.apply(editor.transaction..replaceText(source, 0, 6, 'changed'));
    expect(await edit.apply(editor, 'draft', workspaceId: workspace, documentId: page),
        SamePageSyncedEditResult.conflict,);
    expect(editor.getNodeAtPath([0])?.delta?.toPlainText(), 'changed');
  });

  test('rejects source formatting, cross-document references and locked editor', () async {
    final (formatted, _, formattedMirror) = fixture(
      source: paragraphNode(delta: Delta()..insert('bold', attributes: {'bold': true})),
    );
    expect(capture(formatted, formattedMirror), isNull);
    final (editor, _, mirror) = fixture();
    expect(SamePageSyncedTextEdit.capture(editor, mirror,
        workspaceId: workspace, documentId: 'another',), isNull,);
    final edit = capture(editor, mirror)!;
    editor.editable = false;
    expect(await edit.apply(editor, 'new', workspaceId: workspace, documentId: page),
        SamePageSyncedEditResult.unavailable,);
    expect(editor.getNodeAtPath([0])?.delta?.toPlainText(), 'before');
  });

  test('rejects deleted source, retargeted mirror and multi-line input', () async {
    final (editor, source, mirror) = fixture();
    final edit = capture(editor, mirror)!;
    expect(await edit.apply(editor, 'a\nb', workspaceId: workspace, documentId: page),
        SamePageSyncedEditResult.invalid,);
    await editor.apply(editor.transaction..updateNode(mirror, {
      SyncedBlockKeys.blockId: 'another',
    }),);
    expect(await edit.apply(editor, 'draft', workspaceId: workspace, documentId: page),
        SamePageSyncedEditResult.conflict,);
    await editor.apply(editor.transaction..deleteNode(source));
    expect(await edit.apply(editor, 'draft', workspaceId: workspace, documentId: page),
        SamePageSyncedEditResult.conflict,);
  });
}
