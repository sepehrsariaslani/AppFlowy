import 'package:appflowy/mobile/presentation/selection_menu/mobile_selection_menu.dart';
import 'package:appflowy/mobile/presentation/selection_menu/mobile_selection_menu_item_widget.dart';
import 'package:appflowy/plugins/document/presentation/editor_configuration.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/material.dart';
import 'package:universal_platform/universal_platform.dart';

import 'notion_desktop_slash_menu.dart';

typedef SlashMenuItemsBuilder = List<SelectionMenuItem> Function(
  EditorState editorState,
  Node node,
);

/// Show the slash menu
///
/// - support
///   - desktop
///
final CharacterShortcutEvent appFlowySlashCommand = CharacterShortcutEvent(
  key: 'show the slash menu',
  character: '/',
  handler: (editorState) async => _showSlashMenu(
    editorState,
    itemsBuilder: (_, __) => standardSelectionMenuItems,
    supportSlashMenuNodeTypes: supportSlashMenuNodeTypes,
  ),
);

CharacterShortcutEvent customAppFlowySlashCommand({
  required SlashMenuItemsBuilder itemsBuilder,
  bool shouldInsertSlash = true,
  bool deleteKeywordsByDefault = false,
  bool singleColumn = true,
  SelectionMenuStyle style = SelectionMenuStyle.light,
  required Set<String> supportSlashMenuNodeTypes,
}) {
  return CharacterShortcutEvent(
    key: 'show the slash menu',
    character: '/',
    handler: (editorState) => _showSlashMenu(
      editorState,
      shouldInsertSlash: shouldInsertSlash,
      deleteKeywordsByDefault: deleteKeywordsByDefault,
      singleColumn: singleColumn,
      style: style,
      supportSlashMenuNodeTypes: supportSlashMenuNodeTypes,
      itemsBuilder: itemsBuilder,
    ),
  );
}

SelectionMenuService? _selectionMenuService;

Future<bool> _showSlashMenu(
  EditorState editorState, {
  required SlashMenuItemsBuilder itemsBuilder,
  bool shouldInsertSlash = true,
  bool singleColumn = true,
  bool deleteKeywordsByDefault = false,
  SelectionMenuStyle style = SelectionMenuStyle.light,
  required Set<String> supportSlashMenuNodeTypes,
}) async {
  final selection = editorState.selection;
  if (selection == null || !editorState.editable || editorState.isDisposed) {
    return false;
  }

  // Check both endpoints before mutating the document. An unsupported
  // shortcut must fall through to the editor without deleting the selection.
  final startNode = editorState.getNodeAtPath(selection.start.path);
  final endNode = editorState.getNodeAtPath(selection.end.path);
  if (startNode == null ||
      endNode == null ||
      !_isSupportSlashMenuNode(startNode, supportSlashMenuNodeTypes) ||
      !_isSupportSlashMenuNode(endNode, supportSlashMenuNodeTypes)) {
    return false;
  }

  if (!selection.isCollapsed) {
    if (!shouldInsertSlash) return false;
    await editorState.deleteSelection(selection);
  }

  final afterSelection = editorState.selection;
  if (afterSelection == null || !afterSelection.isCollapsed) {
    return !selection.isCollapsed;
  }
  final node = editorState.getNodeAtPath(afterSelection.start.path);
  if (node == null ||
      !_isSupportSlashMenuNode(node, supportSlashMenuNodeTypes)) {
    return !selection.isCollapsed;
  }

  final items = itemsBuilder(editorState, node);
  if (shouldInsertSlash) {
    keepEditorFocusNotifier.increase();
  }
  try {
    if (shouldInsertSlash) {
      await editorState.insertTextAtPosition(
        '/',
        position: afterSelection.start,
      );
    }

    // show the slash menu

    final context = editorState.getNodeAtPath(afterSelection.start.path)?.context;
    if (context != null && context.mounted) {
      _selectionMenuService?.dismiss();
      _selectionMenuService = UniversalPlatform.isMobile
          ? MobileSelectionMenu(
              context: context,
              editorState: editorState,
              selectionMenuItems: items,
              deleteSlashByDefault: shouldInsertSlash,
              deleteKeywordsByDefault: deleteKeywordsByDefault,
              singleColumn: singleColumn,
              style: MobileSelectionMenuStyle.fromTheme(Theme.of(context)),
              startOffset: editorState.selection?.start.offset ?? 0,
            )
          : NotionDesktopSlashMenu(
              context: context,
              editorState: editorState,
              items: items,
              hasSlash: shouldInsertSlash,
              style: style,
            );

      if (UniversalPlatform.isMobile) {
        editorState.service.keyboardService?.disable();
        try {
          await _selectionMenuService?.show();
        } finally {
          editorState.service.keyboardService?.enable();
        }
      } else {
        await _selectionMenuService?.show();
      }
    }

    return true;
  } finally {
    if (shouldInsertSlash) {
      WidgetsBinding.instance.addPostFrameCallback(
        (_) => keepEditorFocusNotifier.decrease(),
      );
    }
  }
}

bool _isSupportSlashMenuNode(
  Node node,
  Set<String> supportSlashMenuNodeWhiteList,
) {
  // Check if current node type is supported
  if (!supportSlashMenuNodeWhiteList.contains(node.type)) {
    return false;
  }

  // If node has a parent and level > 1, recursively check parent nodes
  if (node.level > 1 && node.parent != null) {
    return _isSupportSlashMenuNode(
      node.parent!,
      supportSlashMenuNodeWhiteList,
    );
  }

  return true;
}
