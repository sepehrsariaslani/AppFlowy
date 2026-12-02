import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/clipboard_service.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/local_block_link.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/synced_block/synced_block_source_snapshot.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

bool canCopySyncedBlockReference(
  EditorState editorState, {
  Node? node,
}) {
  if (editorState.isDisposed || !editorState.editable) return false;

  final selection = editorState.selection;
  var sourceNode = node;
  if (sourceNode == null) {
    if (selection == null || !selection.isSingle) return false;
    sourceNode = editorState.getNodeAtPath(selection.normalized.start.path);
  }
  if (sourceNode == null ||
      sourceNode.path.isEmpty ||
      !isSupportedSyncedBlockSnapshot(sourceNode) ||
      editorState.getNodeAtPath(sourceNode.path)?.id != sourceNode.id) {
    return false;
  }
  final sourcePath = sourceNode.path;
  final sourceId = sourceNode.id;

  if (editorState.selectionType == SelectionType.block) {
    if (selection == null) return false;
    final selectedNodes =
        editorState.getNodesInSelection(selection.normalized);
    final selectedInsideSource = selectedNodes.every((selected) {
      if (selected.path.length < sourcePath.length) return false;
      for (var index = 0; index < sourcePath.length; index++) {
        if (selected.path[index] != sourcePath[index]) return false;
      }
      return true;
    });
    if (selectedNodes.isEmpty ||
        !selectedNodes.any((selected) => selected.id == sourceId) ||
        !selectedInsideSource) {
      return false;
    }
  }

  try {
    return editorState.document.root.context
            ?.read<DocumentBloc?>()
            ?.state.userProfilePB
            ?.workspaceType ==
        WorkspaceTypePB.LocalW;
  } catch (_) {
    return false;
  }
}

Future<bool> copySyncedBlockReference(
  EditorState editorState, {
  Node? node,
}) async {
  if (!canCopySyncedBlockReference(editorState, node: node)) return false;

  try {
    final documentBloc =
        editorState.document.root.context?.read<DocumentBloc?>();
    if (documentBloc == null ||
        documentBloc.state.userProfilePB?.workspaceType !=
            WorkspaceTypePB.LocalW) {
      return false;
    }

    final selection = editorState.selection;
    final sourceNode = node ??
        (selection == null
            ? null
            : editorState.getNodeAtPath(selection.normalized.start.path));
    if (sourceNode == null) return false;
    final pageId = documentBloc.documentId;
    final workspace = await FolderEventReadCurrentWorkspace().send();
    final workspaceId = workspace.fold((value) => value.id, (_) => '');
    if (workspaceId.isEmpty ||
        !await RustPageAccessLevelRepositoryImpl().canReadPage(pageId)) {
      return false;
    }

    final currentWorkspace = await FolderEventReadCurrentWorkspace().send();
    final currentWorkspaceId =
        currentWorkspace.fold((value) => value.id, (_) => '');
    if (currentWorkspaceId != workspaceId ||
        documentBloc.state.userProfilePB?.workspaceType !=
            WorkspaceTypePB.LocalW ||
        editorState.isDisposed ||
        editorState.getNodeAtPath(sourceNode.path)?.id != sourceNode.id) {
      return false;
    }

    await getIt<ClipboardService>().setData(
      ClipboardServiceData(
        plainText: LocalBlockLink.build(
          workspaceId: workspaceId,
          pageId: pageId,
          blockId: sourceNode.id,
          isSyncedBlock: true,
        ),
      ),
    );
    return true;
  } catch (_) {
    return false;
  }
}
