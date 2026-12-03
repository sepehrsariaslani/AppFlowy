import 'dart:async';

import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/paste_from_block_link.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/mention/mention_block.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/synced_block/synced_block_component.dart';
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

  EditorState emptyEditor() {
    final state = EditorState(
      document: Document(root: pageNode(children: [paragraphNode()])),
    );
    addTearDown(state.dispose);
    state.selection = Selection.collapsed(Position(path: [0]));
    return state;
  }

  BlockLinkPasteServices services({
    Future<String?> Function()? workspace,
    Future<bool> Function(String)? canRead,
    bool isLocalWorkspace = true,
  }) =>
      BlockLinkPasteServices(
        baseWebDomain: 'https://notes.example.com',
        readWorkspaceId: workspace ?? () async => 'workspace',
        canReadPage: canRead ?? (_) async => true,
        isLocalWorkspace: isLocalWorkspace,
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

  test('pastes a live block reference only into an empty local paragraph',
      () async {
    final state = emptyEditor();
    const syncedUrl =
        'appflowy-local:/workspace/workspace/page/source-page?blockId=source-block&sync=1';

    expect(
      await state.pasteAppFlowySharePageLink(
        syncedUrl,
        services: services(),
      ),
      isTrue,
    );

    final block = state.getNodeAtPath([0])!;
    expect(block.type, SyncedBlockKeys.type);
    expect(block.attributes[SyncedBlockKeys.workspaceId], 'workspace');
    expect(block.attributes[SyncedBlockKeys.pageId], 'source-page');
    expect(block.attributes[SyncedBlockKeys.blockId], 'source-block');
    expect(state.getNodeAtPath([1])?.type, ParagraphBlockKeys.type);

    expect(
      await state.pasteAppFlowySharePageLink(
        syncedUrl,
        services: services(),
      ),
      isTrue,
    );
    final secondMirror = state.getNodeAtPath([1])!;
    expect(secondMirror.type, SyncedBlockKeys.type);
    expect(secondMirror.id, isNot(block.id));
    expect(
      secondMirror.attributes[SyncedBlockKeys.blockId],
      block.attributes[SyncedBlockKeys.blockId],
    );
    expect(state.getNodeAtPath([2])?.type, ParagraphBlockKeys.type);
  });

  test('unlink replaces only the selected mirror with an independent copy', () async {
    final source = paragraphNode(text: 'source text');
    final mirror = syncedBlockNode(workspaceId: 'workspace', pageId: 'page', blockId: source.id);
    final sibling = paragraphNode(text: 'keep me');
    final state = EditorState(document: Document(root: pageNode(children: [mirror, sibling])));
    addTearDown(state.dispose);

    expect(await unlinkSyncedBlockReference(state, mirror, source), isTrue);
    final detached = state.getNodeAtPath([0])!;
    expect(detached.delta!.toPlainText(), 'source text');
    expect(detached.id, isNot(source.id));
    expect(detached.id, isNot(mirror.id));
    expect(state.getNodeAtPath([1])?.id, sibling.id);
    expect(state.getNodeAtPath([1])?.delta?.toPlainText(), 'keep me');
    expect(await unlinkSyncedBlockReference(state, mirror, source), isFalse);
  });

  test('fails closed for Cloud, other workspace, and non-empty destinations',
      () async {
    const syncedUrl =
        'appflowy-local:/workspace/workspace/page/source-page?blockId=source-block&sync=1';
    final cloudEditor = emptyEditor();
    expect(
      await cloudEditor.pasteAppFlowySharePageLink(
        syncedUrl,
        services: services(isLocalWorkspace: false),
      ),
      isFalse,
    );
    expect(cloudEditor.getNodeAtPath([0])?.type, ParagraphBlockKeys.type);

    final otherWorkspaceEditor = emptyEditor();
    expect(
      await otherWorkspaceEditor.pasteAppFlowySharePageLink(
        syncedUrl,
        services: services(workspace: () async => 'other-workspace'),
      ),
      isFalse,
    );
    expect(otherWorkspaceEditor.getNodeAtPath([0])?.type, ParagraphBlockKeys.type);

    final nonEmptyEditor = editor();
    nonEmptyEditor.selection = Selection.collapsed(Position(path: [0], offset: 0));
    expect(
      await nonEmptyEditor.pasteAppFlowySharePageLink(
        syncedUrl,
        services: services(),
      ),
      isFalse,
    );
    expect(nonEmptyEditor.getNodeAtPath([0])!.delta!.toPlainText(), 'hello world');
  });

  test('denies inaccessible source and ignores a stale destination selection',
      () async {
    const syncedUrl =
        'appflowy-local:/workspace/workspace/page/source-page?blockId=source-block&sync=1';
    final deniedEditor = emptyEditor();
    expect(
      await deniedEditor.pasteAppFlowySharePageLink(
        syncedUrl,
        services: services(canRead: (_) async => false),
      ),
      isFalse,
    );
    expect(deniedEditor.getNodeAtPath([0])?.type, ParagraphBlockKeys.type);

    final errorEditor = emptyEditor();
    expect(
      await errorEditor.pasteAppFlowySharePageLink(
        syncedUrl,
        services: services(
          canRead: (_) async => throw StateError('access lookup failed'),
        ),
      ),
      isFalse,
    );
    expect(errorEditor.getNodeAtPath([0])?.type, ParagraphBlockKeys.type);

    final workspaceErrorEditor = emptyEditor();
    expect(
      await workspaceErrorEditor.pasteAppFlowySharePageLink(
        syncedUrl,
        services: services(
          workspace: () async => throw StateError('workspace lookup failed'),
        ),
      ),
      isFalse,
    );
    expect(
      workspaceErrorEditor.getNodeAtPath([0])?.type,
      ParagraphBlockKeys.type,
    );

    final staleEditor = emptyEditor();
    final access = Completer<bool>();
    final result = staleEditor.pasteAppFlowySharePageLink(
      syncedUrl,
      services: services(canRead: (_) => access.future),
    );
    await Future<void>.delayed(Duration.zero);
    staleEditor.selection = Selection.collapsed(Position(path: [0], offset: 1));
    access.complete(true);

    expect(await result, isFalse);
    expect(staleEditor.getNodeAtPath([0])?.type, ParagraphBlockKeys.type);
  });
}
