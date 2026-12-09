import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/application/document_data_pb_extension.dart';
import 'package:appflowy/plugins/document/presentation/editor_notification.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/clipboard_service.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/local_block_link.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy/plugins/shared/share/constants.dart';
import 'package:appflowy/plugins/trash/application/prelude.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/workspace/application/view/prelude.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_editor/appflowy_editor.dart'
    hide QuoteBlockKeys, quoteNode;
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'notion_block_range.dart';
import '../synced_block/synced_block_copy.dart';
import '../undo_redo/notion_history.dart';

class BlockActionOptionState {}

class BlockActionOptionCubit extends Cubit<BlockActionOptionState> {
  BlockActionOptionCubit({
    required this.editorState,
    required this.blockComponentBuilder,
  }) : super(BlockActionOptionState());

  final EditorState editorState;
  final Map<String, BlockComponentBuilder> blockComponentBuilder;

  Future<void> handleAction(OptionAction action, Node node) async {
    if (editorState.isDisposed ||
        !editorState.editable ||
        node.path.isEmpty ||
        editorState.getNodeAtPath(node.path)?.id != node.id) {
      return;
    }
    if (action == OptionAction.moveUp || action == OptionAction.moveDown) {
      final nodes = selectedSiblingBlocks(editorState, node);
      final destination = adjacentSiblingSlot(
        nodes,
        down: action == OptionAction.moveDown,
      );
      if (destination == null) return;
      final move = buildSiblingMove(editorState, nodes, destination);
      if (move == null) return;
      sealEditorHistory(editorState);
      EditorNotification.dragStart().post(editorState: editorState);
      try {
        await editorState.apply(move, skipHistoryDebounce: true);
      } finally {
        EditorNotification.dragEnd().post(editorState: editorState);
      }
      return;
    }
    final transaction = editorState.transaction;
    switch (action) {
      case OptionAction.delete:
        _deleteBlocks(transaction, node);
        break;
      case OptionAction.duplicate:
        await _duplicateBlock(transaction, node);
        EditorNotification.paste().post(editorState: editorState);
        break;
      case OptionAction.moveUp:
      case OptionAction.moveDown:
        return;
      case OptionAction.copyLinkToBlock:
        await _copyLinkToBlock(node);
        break;
      case OptionAction.copyAsSyncedBlock:
        await _copyAsSyncedBlock(node);
        break;
      case OptionAction.setToPageWidth:
        await _setToPageWidth(node);
        break;
      case OptionAction.distributeColumnsEvenly:
        await _distributeColumnsEvenly(node);
        break;
      case OptionAction.align:
      case OptionAction.color:
      case OptionAction.divider:
      case OptionAction.depth:
      case OptionAction.turnInto:
        throw UnimplementedError();
    }

    if (transaction.operations.isNotEmpty) {
      sealEditorHistory(editorState);
      await editorState.apply(transaction, skipHistoryDebounce: true);
    }
  }

  /// If the selection is a block selection, delete the selected blocks.
  /// Otherwise, delete the selected block.
  void _deleteBlocks(Transaction transaction, Node selectedNode) {
    final deletion = buildSiblingDeletion(
      editorState,
      selectedSiblingBlocks(editorState, selectedNode),
    );
    if (deletion == null) return;
    transaction.operations = deletion.operations.toList();
    transaction.afterSelection = deletion.afterSelection;
    transaction.customSelectionType = SelectionType.inline;
  }

  Future<void> _duplicateBlock(Transaction transaction, Node node) async {
    final nodes = selectedSiblingBlocks(editorState, node);
    if (!isLiveSiblingRange(editorState, nodes) ||
        nodes.any((node) => !canMoveBlock(node))) {
      return;
    }
    for (final selected in nodes) {
      _validateNode(selected);
    }
    final copies = nodes.map(_copyBlock).toList(growable: false);
    final destination = nodes.last.path.next;
    transaction
      ..insertNodes(destination, copies, deepCopy: false)
      ..customSelectionType = SelectionType.block
      ..afterSelection = Selection(
        start: Position(path: destination),
        end: Position(
          path: destination.nextNPath(copies.length - 1),
          offset: copies.last.delta?.length ?? 1,
        ),
      );
  }

  void _validateNode(Node node) {
    final type = node.type;
    final builder = blockComponentBuilder[type];

    if (builder == null) {
      Log.error('Block type $type is not supported');
      return;
    }

    final valid = builder.validate(node);
    if (!valid) {
      Log.error('Block type $type is not valid');
    }
  }

  Node _copyBlock(Node node) {
    Node copiedNode = node.deepCopy();

    final type = node.type;
    final builder = blockComponentBuilder[type];

    if (builder == null) {
      Log.error('Block type $type is not supported');
    } else {
      final valid = builder.validate(node);
      if (!valid) {
        Log.error('Block type $type is not valid');
        if (node.type == TableBlockKeys.type) {
          copiedNode = _fixTableBlock(node);
          copiedNode = _convertTableToSimpleTable(copiedNode);
        }
      } else {
        if (node.type == TableBlockKeys.type) {
          copiedNode = _convertTableToSimpleTable(node);
        }
      }
    }

    return copiedNode;
  }

  Node _fixTableBlock(Node node) {
    if (node.type != TableBlockKeys.type) {
      return node;
    }

    // the table node should contains colsLen and rowsLen
    final colsLen = node.attributes[TableBlockKeys.colsLen];
    final rowsLen = node.attributes[TableBlockKeys.rowsLen];
    if (colsLen == null || rowsLen == null) {
      return node;
    }

    final newChildren = <Node>[];
    final children = node.children;

    // based on the colsLen and rowsLen, iterate the children and fix the data
    for (var i = 0; i < rowsLen; i++) {
      for (var j = 0; j < colsLen; j++) {
        final cell = children
            .where(
              (n) =>
                  n.attributes[TableCellBlockKeys.rowPosition] == i &&
                  n.attributes[TableCellBlockKeys.colPosition] == j,
            )
            .firstOrNull;
        if (cell != null) {
          newChildren.add(cell.deepCopy());
        } else {
          newChildren.add(
            tableCellNode('', i, j),
          );
        }
      }
    }

    return node.copyWith(
      children: newChildren,
      attributes: {
        ...node.attributes,
        TableBlockKeys.colsLen: colsLen,
        TableBlockKeys.rowsLen: rowsLen,
      },
    );
  }

  Node _convertTableToSimpleTable(Node node) {
    if (node.type != TableBlockKeys.type) {
      return node;
    }

    // the table node should contains colsLen and rowsLen
    final colsLen = node.attributes[TableBlockKeys.colsLen];
    final rowsLen = node.attributes[TableBlockKeys.rowsLen];
    if (colsLen == null || rowsLen == null) {
      return node;
    }

    final rows = <List<Node>>[];
    final children = node.children;
    for (var i = 0; i < rowsLen; i++) {
      final row = <Node>[];
      for (var j = 0; j < colsLen; j++) {
        final cell = children
            .where(
              (n) =>
                  n.attributes[TableCellBlockKeys.rowPosition] == i &&
                  n.attributes[TableCellBlockKeys.colPosition] == j,
            )
            .firstOrNull;
        row.add(
          simpleTableCellBlockNode(
            children: [cell?.children.first.deepCopy() ?? paragraphNode()],
          ),
        );
      }
      rows.add(row);
    }

    return simpleTableBlockNode(
      children: rows.map((e) => simpleTableRowBlockNode(children: e)).toList(),
    );
  }

  Future<void> _copyLinkToBlock(Node node) async {
    List<Node> nodes = [node];

    final selection = editorState.selection;
    final selectionType = editorState.selectionType;
    if (selectionType == SelectionType.block && selection != null) {
      nodes = editorState.getNodesInSelection(selection.normalized);
    }

    final context = editorState.document.root.context;
    final documentBloc = context?.read<DocumentBloc?>();
    final viewId = documentBloc?.documentId;
    if (viewId == null) {
      return;
    }

    final targets =
        nodes.map((e) => (path: e.path.toList(), id: e.id)).toList();
    bool targetsAreLive() =>
        !isClosed &&
        !editorState.isDisposed &&
        editorState.editable &&
        targets.isNotEmpty &&
        targets.every((target) =>
            editorState.getNodeAtPath(target.path)?.id == target.id,);

    final workspace = await FolderEventReadCurrentWorkspace().send();
    if (!targetsAreLive() || context?.mounted != true) return;
    final workspaceId = workspace.fold(
      (l) => l.id,
      (r) => '',
    );

    if (workspaceId.isEmpty || viewId.isEmpty) {
      Log.error('Failed to get workspace id: $workspaceId or view id: $viewId');
      return;
    }

    // The editor can remain mounted briefly while a workspace is changed.
    // Check again before generating the link; source-document workspace
    // identity still needs an authoritative backend binding.
    final currentWorkspace = await FolderEventReadCurrentWorkspace().send();
    if (!targetsAreLive() ||
        context?.mounted != true ||
        currentWorkspace.fold((value) => value.id, (_) => '') != workspaceId) {
      return;
    }

    final blockIds = targets.map((e) => e.id);
    final links = blockIds.map((blockId) {
      if (documentBloc?.isLocalMode == true) {
        return LocalBlockLink.build(
          workspaceId: workspaceId,
          pageId: viewId,
          blockId: blockId,
        );
      }
      return ShareConstants.buildShareUrl(
        workspaceId: workspaceId,
        viewId: viewId,
        blockId: blockId,
      );
    });

    var copied = false;
    try {
      copied = await getIt<ClipboardService>().trySetData(
        ClipboardServiceData(plainText: links.join('\n')),
      );
    } catch (_) {
      // Report a clipboard write failure instead of implying success.
    }
    if (context?.mounted == true) {
      showToastNotification(
        message: copied
            ? LocaleKeys.shareAction_copyLinkToBlockSuccess.tr()
            : LocaleKeys.shareAction_copyLinkFailed.tr(),
      );
    }
  }

  Future<void> _copyAsSyncedBlock(Node node) async {
    await copySyncedBlockReference(editorState, node: node);
    emit(BlockActionOptionState());
  }

  static Future<bool> turnIntoBlock(
    String type,
    Node node,
    EditorState editorState, {
    int? level,
    String? currentViewId,
    bool keepSelection = false,
  }) async {
    final selection = editorState.selection;
    if (editorState.isDisposed ||
        !editorState.editable ||
        selection == null ||
        editorState.getNodeAtPath(node.path)?.id != node.id) {
      return false;
    }
    final start = selection.normalized.start.path;
    final end = selection.normalized.end.path;
    // Do not flatten unrelated branches by filtering only by depth.
    // A selected ancestor with its own descendants remains a valid target.
    if (start.isEmpty ||
        end.isEmpty ||
        (!start.parent.equals(end.parent) && !start.isAncestorOf(end))) {
      return false;
    }

    // Notify the transaction service that the next apply is from turn into action
    EditorNotification.turnInto().post(editorState: editorState);

    final toType = type;

    // only handle the node in the same depth
    final selectedNodes = editorState
        .getNodesInSelection(selection.normalized)
        .where((e) => e.path.length == node.path.length)
        .toList();
    if (selectedNodes.isEmpty ||
        !isLiveSiblingRange(editorState, selectedNodes)) {
      return false;
    }
    Log.info('turnIntoBlock selectedNodes $selectedNodes');

    // try to turn into a single toggle heading block
    if (await turnIntoSingleToggleHeading(
      type: toType,
      selectedNodes: selectedNodes,
      level: level,
      editorState: editorState,
      afterSelection: keepSelection ? selection : null,
    )) {
      return true;
    }

    // try to turn into a page block
    if (currentViewId != null &&
        await turnIntoPage(
          type: toType,
          selectedNodes: selectedNodes,
          selection: selection,
          currentViewId: currentViewId,
          editorState: editorState,
        )) {
      return true;
    }

    final insertedNode = <Node>[];
    for (final node in selectedNodes) {
      Log.info('Turn into block: from ${node.type} to $type');

      Node afterNode = node.copyWith(
        type: type,
        attributes: {
          if (toType == HeadingBlockKeys.type) HeadingBlockKeys.level: level,
          if (toType == ToggleListBlockKeys.type)
            ToggleListBlockKeys.level: level,
          if (toType == TodoListBlockKeys.type)
            TodoListBlockKeys.checked: false,
          blockComponentBackgroundColor:
              node.attributes[blockComponentBackgroundColor],
          blockComponentTextDirection:
              node.attributes[blockComponentTextDirection],
          blockComponentDelta: (node.delta ?? Delta()).toJson(),
        },
      );

      // heading block should not have children
      if ([HeadingBlockKeys.type].contains(toType)) {
        afterNode = afterNode.copyWith(children: []);
        afterNode = await _handleSubPageNode(afterNode, node);
        insertedNode.add(afterNode);
        insertedNode.addAll(node.children.map((e) => e.deepCopy()));
      } else if (!EditorOptionActionType.turnInto.supportTypes
          .contains(node.type)) {
        afterNode = node.deepCopy();
        insertedNode.add(afterNode);
      } else {
        afterNode = await _handleSubPageNode(afterNode, node);
        insertedNode.add(afterNode);
      }
    }

    final transaction = editorState.transaction;
    transaction.insertNodes(
      node.path,
      insertedNode,
    );
    transaction.deleteNodes(selectedNodes);
    if (keepSelection) transaction.afterSelection = selection;
    await editorState.apply(transaction);

    return true;
  }

  /// Takes the new [Node] and the Node which is a SubPageBlock.
  ///
  /// Returns the altered [Node] with the delta as the Views' name.
  ///
  static Future<Node> _handleSubPageNode(Node node, Node subPageNode) async {
    if (subPageNode.type != SubPageBlockKeys.type) {
      return node;
    }

    final delta = await _deltaFromSubPageNode(subPageNode);
    return node.copyWith(
      attributes: {
        ...node.attributes,
        blockComponentDelta: (delta ?? Delta()).toJson(),
      },
    );
  }

  /// Returns the [Delta] from a SubPage [Node], where the
  /// [Delta] is the views' name.
  ///
  static Future<Delta?> _deltaFromSubPageNode(Node node) async {
    if (node.type != SubPageBlockKeys.type) {
      return null;
    }

    final viewId = node.attributes[SubPageBlockKeys.viewId];
    final viewOrFailure = await ViewBackendService.getView(viewId);
    final view = viewOrFailure.toNullable();
    if (view != null) {
      return Delta(operations: [TextInsert(view.name)]);
    }

    Log.error("Failed to get view by id($viewId)");
    return null;
  }

  // turn a single node into toggle heading block
  // 1. find the sibling nodes after the selected node until
  //  meet the first node that contains level and its value is greater or equal to the level
  // 2. move the found nodes in the selected node
  //
  // example:
  // Toggle Heading 1 <- selected node
  // - bulleted item 1
  // - bulleted item 2
  // - bulleted item 3
  // Heading 1
  // - paragraph 1
  // - paragraph 2
  // when turning "Toggle Heading 1" into toggle heading, the bulleted items will be moved into the toggle heading
  static Future<bool> turnIntoSingleToggleHeading({
    required String type,
    required List<Node> selectedNodes,
    required EditorState editorState,
    int? level,
    Delta? delta,
    Selection? afterSelection,
  }) async {
    // only support turn a single node into toggle heading block
    if (type != ToggleListBlockKeys.type ||
        selectedNodes.length != 1 ||
        level == null) {
      return false;
    }

    // find the sibling nodes after the selected node until
    final insertedNodes = <Node>[];
    final node = selectedNodes.first;
    Path path = node.path.next;
    Node? nextNode = editorState.getNodeAtPath(path);
    while (nextNode != null) {
      if (nextNode.type == HeadingBlockKeys.type &&
          nextNode.attributes[HeadingBlockKeys.level] != null &&
          nextNode.attributes[HeadingBlockKeys.level]! <= level) {
        break;
      }

      if (nextNode.type == ToggleListBlockKeys.type &&
          nextNode.attributes[ToggleListBlockKeys.level] != null &&
          nextNode.attributes[ToggleListBlockKeys.level]! <= level) {
        break;
      }

      insertedNodes.add(nextNode);

      path = path.next;
      nextNode = editorState.getNodeAtPath(path);
    }

    Log.info('insertedNodes $insertedNodes');

    Log.info(
      'Turn into block: from ${node.type} to $type',
    );

    Delta newDelta = delta ?? (node.delta ?? Delta());
    if (delta == null && node.type == SubPageBlockKeys.type) {
      newDelta = await _deltaFromSubPageNode(node) ?? Delta();
    }

    final afterNode = node.copyWith(
      type: type,
      attributes: {
        ToggleListBlockKeys.level: level,
        ToggleListBlockKeys.collapsed:
            node.attributes[ToggleListBlockKeys.collapsed] ?? false,
        blockComponentBackgroundColor:
            node.attributes[blockComponentBackgroundColor],
        blockComponentTextDirection:
            node.attributes[blockComponentTextDirection],
        blockComponentDelta: newDelta.toJson(),
      },
      children: [
        ...node.children.map((e) => e.deepCopy()),
        ...insertedNodes.map((e) => e.deepCopy()),
      ],
    );

    final transaction = editorState.transaction;
    transaction.insertNode(
      node.path,
      afterNode,
    );
    transaction.deleteNodes([
      node,
      ...insertedNodes,
    ]);
    if (afterSelection != null) {
      transaction.afterSelection = afterSelection;
    } else if (insertedNodes.isNotEmpty) {
      // select the blocks
      transaction.afterSelection = Selection(
        start: Position(path: node.path.child(0)),
        end: Position(path: node.path.child(insertedNodes.length - 1)),
      );
    } else {
      transaction.afterSelection = transaction.beforeSelection;
    }
    await editorState.apply(transaction);

    return true;
  }

  static Future<bool> turnIntoPage({
    required String type,
    required List<Node> selectedNodes,
    required Selection selection,
    required String currentViewId,
    required EditorState editorState,
  }) async {
    if (type != SubPageBlockKeys.type || selectedNodes.isEmpty) {
      return false;
    }

    if (selectedNodes.length == 1 &&
        selectedNodes.first.type == SubPageBlockKeys.type) {
      return true;
    }

    Log.info('Turn into page');

    final insertedNodes = selectedNodes.map((n) => n.deepCopy()).toList();
    final document = Document.blank()..insert([0], insertedNodes);
    final name = await _extractNameFromNodes(selectedNodes);

    final viewResult = await ViewBackendService.createView(
      layoutType: ViewLayoutPB.Document,
      name: name,
      parentViewId: currentViewId,
      initialDataBytes:
          DocumentDataPBFromTo.fromDocument(document)?.writeToBuffer(),
    );

    await viewResult.fold(
      (view) async {
        final node = subPageNode(viewId: view.id);
        final transaction = editorState.transaction;
        transaction
          ..insertNode(selection.normalized.start.path.next, node)
          ..deleteNodes(selectedNodes)
          ..afterSelection = Selection.collapsed(selection.normalized.start);
        editorState.selectionType = SelectionType.inline;

        await editorState.apply(transaction);

        // We move views after applying transaction to avoid performing side-effects on the views
        final viewIdsToMove = _extractChildViewIds(selectedNodes);
        for (final viewId in viewIdsToMove) {
          // Attempt to put back from trash if necessary
          await TrashService.putback(viewId);

          await ViewBackendService.moveViewV2(
            viewId: viewId,
            newParentId: view.id,
            prevViewId: null,
          );
        }
      },
      (err) async => Log.error(err),
    );

    return true;
  }

  static Future<String> _extractNameFromNodes(List<Node>? nodes) async {
    if (nodes == null || nodes.isEmpty) {
      return '';
    }

    String name = '';
    for (final node in nodes) {
      if (name.length > 30) {
        return name.substring(0, name.length > 30 ? 30 : name.length);
      }

      if (node.delta != null) {
        // "ABC [Hello world]" -> ABC Hello world
        final textInserts = node.delta!.whereType<TextInsert>();
        for (final ti in textInserts) {
          if (ti.attributes?[MentionBlockKeys.mention] != null) {
            // fetch the view name
            final pageId = ti.attributes![MentionBlockKeys.mention]
                [MentionBlockKeys.pageId];
            final viewOrFailure = await ViewBackendService.getView(pageId);

            final view = viewOrFailure.toNullable();
            if (view == null) {
              Log.error('Failed to fetch view with id: $pageId');
              continue;
            }

            name += view.name;
          } else {
            name += ti.data!.toString();
          }
        }

        if (name.isNotEmpty) {
          break;
        }
      }

      if (node.children.isNotEmpty) {
        final n = await _extractNameFromNodes(node.children);
        if (n.isNotEmpty) {
          name = n;
          break;
        }
      }
    }

    return name.substring(0, name.length > 30 ? 30 : name.length);
  }

  static List<String> _extractChildViewIds(List<Node> nodes) {
    final List<String> viewIds = [];
    for (final node in nodes) {
      if (node.type == SubPageBlockKeys.type) {
        final viewId = node.attributes[SubPageBlockKeys.viewId];
        viewIds.add(viewId);
      }

      if (node.children.isNotEmpty) {
        viewIds.addAll(_extractChildViewIds(node.children));
      }

      if (node.delta == null || node.delta!.isEmpty) {
        continue;
      }

      final textInserts = node.delta!.whereType<TextInsert>();
      for (final ti in textInserts) {
        final Map<String, dynamic>? mention =
            ti.attributes?[MentionBlockKeys.mention];
        if (mention != null &&
            mention[MentionBlockKeys.type] == MentionType.childPage.name) {
          final String? viewId = mention[MentionBlockKeys.pageId];
          if (viewId != null) {
            viewIds.add(viewId);
          }
        }
      }
    }

    return viewIds;
  }

  Selection? calculateTurnIntoSelection(
    Node selectedNode,
    Selection? beforeSelection,
  ) {
    final path = selectedNode.path;
    final selection = Selection.collapsed(Position(path: path));

    // if the previous selection is null or the start path is not in the same level as the current block path,
    // then update the selection with the current block path
    // for example,'|' means the selection,
    // case 1: collapsed selection
    // - bulleted item 1
    // - bulleted |item 2
    // when clicking the bulleted item 1, the bulleted item 1 path should be selected
    // case 2: not collapsed selection
    // - bulleted item 1
    // - bulleted |item 2
    // - bulleted |item 3
    // when clicking the bulleted item 1, the bulleted item 1 path should be selected
    if (beforeSelection == null ||
        beforeSelection.start.path.length != path.length ||
        !path.inSelection(beforeSelection)) {
      return selection;
    }
    // if the beforeSelection start with the current block,
    //  then updating the selection with the beforeSelection that may contains multiple blocks
    return beforeSelection;
  }

  Future<void> _setToPageWidth(Node node) async {
    if (node.type != SimpleTableBlockKeys.type) {
      return;
    }

    await editorState.setColumnWidthToPageWidth(tableNode: node);
  }

  Future<void> _distributeColumnsEvenly(Node node) async {
    if (node.type != SimpleTableBlockKeys.type) {
      return;
    }

    await editorState.distributeColumnWidthToPageWidth(tableNode: node);
  }
}
