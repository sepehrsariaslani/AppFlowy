import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/application/document_service.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/clipboard_service.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/custom_paste_command.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/local_block_link.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/mention/mention_block.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';

import '../../shared/util.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('local block link survives a real backend document round trip',
      (tester) async {
    await tester.initializeAppFlowy();
    await tester.tapAnonymousSignInButton();
    await tester.createNewPageWithNameUnderParent(
      name: 'Local link integration',
    );

    final state = tester.editor.getCurrentEditorState();
    final node = state.getNodeAtPath([0])!;
    final context = state.document.root.context!;
    final pageId = context.read<DocumentBloc>().documentId;
    final workspace = await FolderEventReadCurrentWorkspace().send();
    final workspaceId = workspace.fold((value) => value.id, (_) => '');
    expect(workspaceId, isNotEmpty);

    state.selection = Selection.collapsed(Position(path: [0]));
    final link = LocalBlockLink.build(
      workspaceId: workspaceId,
      pageId: pageId,
      blockId: node.id,
    );
    ClipboardService.mockSetData(ClipboardServiceData(plainText: link));
    addTearDown(() => ClipboardService.mockSetData(null));

    await doPaste(state);
    await tester.pumpAndSettle();
    final inserted =
        state.getNodeAtPath([0])!.delta!.whereType<TextInsert>().first;
    final mention = inserted.attributes![MentionBlockKeys.mention] as Map;
    expect(mention[MentionBlockKeys.pageId], pageId);
    expect(mention[MentionBlockKeys.blockId], node.id);

    // The EditorState transaction is sent asynchronously to the Rust backend.
    // Read it back by block ID; do not treat an in-memory editor assertion as
    // evidence that the persisted document received the mention.
    Map? persistedMention;
    for (var attempt = 0; attempt < 30; attempt++) {
      await tester.pump(const Duration(milliseconds: 100));
      final result = await DocumentService().getDocumentNode(
        documentId: pageId,
        blockId: node.id,
      );
      final persistedNode = result.fold((value) => value.$3, (_) => null);
      final inserts = persistedNode?.delta?.whereType<TextInsert>();
      if (inserts != null) {
        for (final insert in inserts) {
          final value = insert.attributes?[MentionBlockKeys.mention];
          if (value is Map) persistedMention = value;
        }
      }
      if (persistedMention != null) break;
    }
    expect(persistedMention, isNotNull);
    expect(persistedMention![MentionBlockKeys.pageId], pageId);
    expect(persistedMention[MentionBlockKeys.blockId], node.id);
  });
}
