import 'package:appflowy/plugins/document/presentation/editor_plugins/mention/mention_block.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/clipboard_selection_snapshot.dart';
import 'package:appflowy/shared/patterns/common_patterns.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_editor/appflowy_editor.dart';

import 'local_block_link.dart';

extension PasteFromBlockLink on EditorState {
  Future<bool> pasteAppFlowySharePageLink(String? sharePageLink) async {
    if (sharePageLink == null || sharePageLink.isEmpty) {
      return false;
    }

    final snapshot = ClipboardSelectionSnapshot.capture(this);
    if (snapshot == null || !editable) return false;

    final localLink = LocalBlockLink.tryParse(sharePageLink);
    if (localLink != null) {
      final workspace = await FolderEventReadCurrentWorkspace().send();
      if (!snapshot.isCurrent(this)) return false;
      final workspaceId = workspace.fold((value) => value.id, (_) => '');
      if (workspaceId.isEmpty || workspaceId != localLink.workspaceId) {
        return false;
      }

      // Do not create a mention to a page the current workspace cannot read.
      final page = await ViewBackendService.getView(localLink.pageId);
      if (!snapshot.isCurrent(this) || page.isFailure) return false;

      return _insertPageMention(
        snapshot,
        pageId: localLink.pageId,
        blockId: localLink.blockId,
      );
    }

    // Check if the link matches the existing cloud share-link format.
    final match = appflowySharePageLinkRegex.firstMatch(sharePageLink);

    if (match == null) {
      return false;
    }

    final workspaceId = match.group(1);
    final pageId = match.group(2);
    final blockId = match.group(3);

    if (workspaceId == null || pageId == null) {
      Log.error(
        'Failed to extract information from block link: $sharePageLink',
      );
      return false;
    }

    if (!snapshot.isCurrent(this)) return false;
    return _insertPageMention(
      snapshot,
      pageId: pageId,
      blockId: blockId,
    );
  }

  Future<bool> _insertPageMention(
    ClipboardSelectionSnapshot snapshot, {
    required String pageId,
    String? blockId,
  }) async {
    if (!snapshot.isCurrent(this) || snapshot.type == SelectionType.block) {
      return false;
    }

    final selection = snapshot.selection.normalized;
    if (!selection.isSingle) return false;

    final node = getNodeAtPath(selection.start.path);
    if (node?.delta == null) return false;

    final transaction = this.transaction;
    if (!selection.isCollapsed) {
      transaction.deleteText(node!, selection.startIndex, selection.length);
    }
    transaction.insertText(
      node!,
      selection.startIndex,
      MentionBlockKeys.mentionChar,
      attributes: MentionBlockKeys.buildMentionPageAttributes(
        mentionType: MentionType.page,
        pageId: pageId,
        blockId: blockId,
      ),
    );
    await apply(transaction);
    return true;
  }
}
