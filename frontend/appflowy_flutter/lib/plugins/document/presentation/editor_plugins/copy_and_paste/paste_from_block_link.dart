import 'package:appflowy/env/cloud_env.dart';
import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/clipboard_selection_snapshot.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/mention/mention_block.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/synced_block/synced_block_component.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/foundation.dart';

import 'cloud_block_link.dart';
import 'local_block_link.dart';

/// Backend boundaries for exercising the real editor transaction in tests.
@visibleForTesting
class BlockLinkPasteServices {
  const BlockLinkPasteServices({
    required this.readWorkspaceId,
    required this.canReadPage,
    required this.baseWebDomain,
    required this.isLocalWorkspace,
  });

  final Future<String?> Function() readWorkspaceId;
  final Future<bool> Function(String pageId) canReadPage;
  final String? baseWebDomain;
  final bool isLocalWorkspace;
}

/// Recognizes only local links and links to the configured cloud installation.
LocalBlockLink? parseAppFlowyBlockLink(
  String? value, {
  @visibleForTesting BlockLinkPasteServices? services,
}) {
  if (value == null || value.isEmpty) return null;
  final localLink = LocalBlockLink.tryParse(value);
  if (localLink != null) return localLink;
  final baseWebDomain = services != null
      ? services.baseWebDomain
      : getIt.isRegistered<AppFlowyCloudSharedEnv>()
          ? getIt<AppFlowyCloudSharedEnv>()
              .appflowyCloudConfig
              .base_web_domain
          : null;
  return baseWebDomain == null
      ? null
      : parseCloudBlockLink(value, baseWebDomain);
}

/// Recognizes only local links and links to the configured cloud installation.
LocalBlockLink? parseAppFlowyBlockLink(
  String? value, {
  @visibleForTesting BlockLinkPasteServices? services,
}) {
  if (value == null || value.isEmpty) return null;
  final localLink = LocalBlockLink.tryParse(value);
  if (localLink != null) return localLink;
  final baseWebDomain = services != null
      ? services.baseWebDomain
      : getIt.isRegistered<AppFlowyCloudSharedEnv>()
          ? getIt<AppFlowyCloudSharedEnv>()
              .appflowyCloudConfig
              .base_web_domain
          : null;
  return baseWebDomain == null
      ? null
      : parseCloudBlockLink(value, baseWebDomain);
}

extension PasteFromBlockLink on EditorState {
  Future<bool> pasteAppFlowySharePageLink(
    String? sharePageLink, {
    @visibleForTesting BlockLinkPasteServices? services,
  }) async {
    if (sharePageLink == null || sharePageLink.isEmpty) {
      return false;
    }

    final snapshot = ClipboardSelectionSnapshot.capture(this);
    if (snapshot == null || !editable) return false;

    final link = parseAppFlowyBlockLink(sharePageLink, services: services);
    if (link != null) {
      Future<String?> readWorkspace() async {
        try {
          if (services != null) return await services.readWorkspaceId();
          final workspace = await FolderEventReadCurrentWorkspace().send();
          return workspace.fold((value) => value.id, (_) => null);
        } catch (_) {
          return null;
        }
      }

      Future<bool> canReadSource() async {
        try {
          if (services != null) return await services.canReadPage(link.pageId);
          return await RustPageAccessLevelRepositoryImpl()
              .canReadPage(link.pageId);
        } catch (_) {
          return false;
        }
      }

      final workspaceId = await readWorkspace();
      if (!snapshot.isCurrent(this)) return false;
      if (workspaceId == null ||
          workspaceId.isEmpty ||
          workspaceId != link.workspaceId) {
        return false;
      }

      if (link is LocalBlockLink && link.isSyncedBlock) {
        final rootContext = document.root.context;
        var isLocalWorkspace = services?.isLocalWorkspace ?? false;
        if (services == null) {
          try {
            isLocalWorkspace =
                rootContext?.read<DocumentBloc?>()?.state.userProfilePB?.workspaceType ==
                    WorkspaceTypePB.LocalW;
          } catch (_) {
            isLocalWorkspace = false;
          }
        }
        if (!isLocalWorkspace) return false;
      }

      // Do not create a mention to a page the current workspace cannot read.
      final canRead = await canReadSource();
      if (!snapshot.isCurrent(this) || !canRead) return false;
      final currentWorkspaceId = await readWorkspace();
      if (!snapshot.isCurrent(this) || currentWorkspaceId != workspaceId) {
        return false;
      }

      if (link is LocalBlockLink && link.isSyncedBlock) {
        return _insertSyncedBlock(
          snapshot,
          workspaceId: link.workspaceId,
          pageId: link.pageId,
          blockId: link.blockId!,
        );
      }

      return _insertPageMention(
        snapshot,
        pageId: link.pageId,
        blockId: link.blockId,
      );
    }
    return false;
  }

  Future<bool> _insertSyncedBlock(
    ClipboardSelectionSnapshot snapshot, {
    required String workspaceId,
    required String pageId,
    required String blockId,
  }) async {
    if (!snapshot.isCurrent(this) ||
        !editable ||
        snapshot.type == SelectionType.block) {
      return false;
    }
    final selection = snapshot.selection.normalized;
    if (!selection.isCollapsed || !selection.isSingle) return false;

    final node = getNodeAtPath(selection.start.path);
    if (node == null ||
        node.path.length != 1 ||
        node.type != ParagraphBlockKeys.type ||
        node.delta == null ||
        node.delta!.toPlainText().isNotEmpty ||
        selection.startIndex != 0) {
      return false;
    }

    final transaction = this.transaction
      ..insertNodes(
        node.path,
        [
          syncedBlockNode(
            workspaceId: workspaceId,
            pageId: pageId,
            blockId: blockId,
          ),
          paragraphNode(),
        ],
      )
      ..deleteNode(node)
      ..afterSelection = Selection.collapsed(
        Position(path: node.path.next),
      );
    await apply(transaction);
    return true;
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
