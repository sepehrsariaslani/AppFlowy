import 'dart:async';

import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/paste_from_block_link.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/mention/mention_block.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/undo_redo/notion_history.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  EditorState editor() {
    final state = EditorState(
      document: Document(
        root: pageNode(children: [paragraphNode(text: 'hello world')]),
      ),
    );
    addTearDown(state.dispose);
    state.selection = Selection(
      start: Position(path: [0], offset: 6),
      end: Position(path: [0], offset: 11),
    );
    return state;
  }

  BlockLinkPasteServices services({
    Future<String?> Function()? workspace,
    Future<bool> Function(String)? canRead,
  }) =>
      BlockLinkPasteServices(
        baseWebDomain: 'https://notes.example.com',
        readWorkspaceId: workspace ?? () async => 'workspace',
        canReadPage: canRead ?? (_) async => true,
      );

  const url = 'https://notes.example.com/app/workspace/page?blockId=block';

  test('replaces selected text with a page and block mention', () async {
    final state = editor();
    expect(
      await state.pasteAppFlowySharePageLink(url, services: services()),
      isTrue,
    );
    final delta = state.getNodeAtPath([0])!.delta!;
    expect(delta.toPlainText(), 'hello \$');
    final mention = delta
        .whereType<TextInsert>()
        .last
        .attributes![MentionBlockKeys.mention];
    expect(mention[MentionBlockKeys.pageId], 'page');
    expect(mention[MentionBlockKeys.blockId], 'block');
  });

  test('does not change a new selection while page access is loading',
      () async {
    final state = editor();
    final access = Completer<bool>();
    final result = state.pasteAppFlowySharePageLink(
      url,
      services: services(canRead: (_) => access.future),
    );
    await Future<void>.delayed(Duration.zero);
    state.selection = Selection.collapsed(Position(path: [0]));
    access.complete(true);
    expect(await result, isFalse);
    expect(state.getNodeAtPath([0])!.delta!.toPlainText(), 'hello world');
  });

  test('does not insert after changing workspace or denying page access',
      () async {
    final state = editor();
    var calls = 0;
    final changed =
        services(workspace: () async => ++calls == 1 ? 'workspace' : 'other');
    expect(
      await state.pasteAppFlowySharePageLink(url, services: changed),
      isFalse,
    );
    expect(
      await state.pasteAppFlowySharePageLink(
        url,
        services: services(canRead: (_) async => false),
      ),
      isFalse,
    );
    expect(state.getNodeAtPath([0])!.delta!.toPlainText(), 'hello world');
  });

  test('undo and redo restore the text and the block mention', () async {
    final state = editor();
    expect(
      await state.pasteAppFlowySharePageLink(url, services: services()),
      isTrue,
    );
    expect(performEditorHistory(state, redo: false), isTrue);
    expect(state.getNodeAtPath([0])!.delta!.toPlainText(), 'hello world');
    expect(performEditorHistory(state, redo: true), isTrue);
    final delta = state.getNodeAtPath([0])!.delta!;
    expect(delta.toPlainText(), 'hello \$');
    expect(
      delta.whereType<TextInsert>().last.attributes![MentionBlockKeys.mention]
          [MentionBlockKeys.blockId],
      'block',
    );
  });

  test('does not overwrite content edited during page lookup', () async {
    final state = editor();
    final access = Completer<bool>();
    final result = state.pasteAppFlowySharePageLink(
      url,
      services: services(canRead: (_) => access.future),
    );
    await Future<void>.delayed(Duration.zero);
    final node = state.getNodeAtPath([0])!;
    await state.apply(state.transaction..insertText(node, 0, 'new '));
    access.complete(true);
    expect(await result, isFalse);
    expect(state.getNodeAtPath([0])!.delta!.toPlainText(), 'new hello world');
  });
}
