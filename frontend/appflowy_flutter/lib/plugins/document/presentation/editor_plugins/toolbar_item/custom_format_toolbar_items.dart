import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/document/presentation/editor_page.dart';
import 'package:appflowy/plugins/document/presentation/editor_style.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
// ignore: implementation_imports
import 'package:appflowy_editor/src/editor/toolbar/desktop/items/utils/tooltip_util.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/style_widget/icon_button.dart';
import 'package:flutter/material.dart';

import 'custom_placeholder_toolbar_item.dart';
import 'toolbar_id_enum.dart';

final List<ToolbarItem> customMarkdownFormatItems = [
  _FormatToolbarItem(
    id: ToolbarId.bold,
    name: 'bold',
    svg: FlowySvgs.toolbar_bold_m,
  ),
  group1PaddingItem,
  _FormatToolbarItem(
    id: ToolbarId.underline,
    name: 'underline',
    svg: FlowySvgs.toolbar_underline_m,
  ),
  group1PaddingItem,
  _FormatToolbarItem(
    id: ToolbarId.italic,
    name: 'italic',
    svg: FlowySvgs.toolbar_inline_italic_m,
  ),
  group1PaddingItem,
  _FormatToolbarItem(
    id: ToolbarId.strikethrough,
    name: 'strikethrough',
    svg: FlowySvgs.type_strikethrough_m,
  ),
];

final ToolbarItem customInlineCodeItem = _FormatToolbarItem(
  id: ToolbarId.code,
  name: 'code',
  svg: FlowySvgs.toolbar_inline_code_m,
  group: 2,
);

class _FormatToolbarItem extends ToolbarItem {
  _FormatToolbarItem({
    required ToolbarId id,
    required String name,
    required FlowySvgData svg,
    super.group = 1,
  }) : super(
          id: id.id,
          isActive: (state) =>
              state.editable && !state.isDisposed && showInAnyTextType(state),
          builder: (
            context,
            editorState,
            highlightColor,
            iconColor,
            tooltipBuilder,
          ) {
            final selection = editorState.selection;
            if (selection == null || selection.isCollapsed) {
              return const SizedBox.shrink();
            }
            final nodes = editorState.getNodesInSelection(selection.normalized);
            final nodeIds = nodes.map((node) => node.id).toList(growable: false);
            final isHighlight = isNotionInlineFormatSelected(
              editorState, name,
            );
            final hoverColor = isHighlight
                ? highlightColor
                : EditorStyleCustomizer.toolbarHoverColor(context);
            final theme = AppFlowyTheme.of(context);
            final colors = Theme.of(context).colorScheme;

            final child = Semantics(
              selected: isHighlight,
              button: true,
              label: _getTooltipText(id),
              child: FlowyIconButton(
                width: 36,
                height: 32,
                hoverColor: hoverColor,
                isSelected: isHighlight,
                icon: FlowySvg(
                  svg,
                  size: const Size.square(18),
                  color: isHighlight
                      ? colors.onSurface
                      : theme.iconColorScheme.primary,
                ),
                onPressed: () async {
                  if (!isNotionInlineSelectionCurrent(
                    editorState, selection, nodeIds,
                  )) {
                    return;
                  }
                  await editorState.toggleAttribute(name, selection: selection);
                },
              ),
            );

            if (tooltipBuilder != null) {
              return tooltipBuilder(
                context,
                id.id,
                _getTooltipText(id),
                child,
              );
            }
            return child;
          },
        );
}

String _getTooltipText(ToolbarId id) {
  switch (id) {
    case ToolbarId.underline:
      return '${LocaleKeys.toolbar_underline.tr()}${shortcutTooltips(
        '⌘ + U',
        'CTRL + U',
        'CTRL + U',
      )}';
    case ToolbarId.bold:
      return '${LocaleKeys.toolbar_bold.tr()}${shortcutTooltips(
        '⌘ + B',
        'CTRL + B',
        'CTRL + B',
      )}';
    case ToolbarId.italic:
      return '${LocaleKeys.toolbar_italic.tr()}${shortcutTooltips(
        '⌘ + I',
        'CTRL + I',
        'CTRL + I',
      )}';
    case ToolbarId.strikethrough:
      return '${LocaleKeys.editor_strikethrough.tr()}${shortcutTooltips(
        '⌘ + Shift + S',
        'CTRL + SHIFT + S',
        'CTRL + SHIFT + S',
      )}';
    case ToolbarId.code:
      return '${LocaleKeys.document_toolbar_inlineCode.tr()}${shortcutTooltips(
        '⌘ + E',
        'CTRL + E',
        'CTRL + E',
      )}';
    default:
      return '';
  }
}

bool isNotionInlineSelectionCurrent(
  EditorState state,
  Selection selection,
  List<String> nodeIds,
) {
  if (state.isDisposed || !state.editable || selection.isCollapsed ||
      state.selection != selection || nodeIds.isEmpty) {
    return false;
  }
  final nodes = state.getNodesInSelection(selection.normalized);
  if (nodes.length != nodeIds.length) return false;
  for (var i = 0; i < nodes.length; i++) {
    if (nodes[i].id != nodeIds[i] || nodes[i].delta == null) return false;
  }
  return true;
}

bool isNotionInlineFormatSelected(EditorState state, String attribute) {
  final selection = state.selection;
  if (state.isDisposed || selection == null || selection.isCollapsed) {
    return false;
  }
  final nodes = state.getNodesInSelection(selection.normalized);
  if (nodes.isEmpty || nodes.any((node) => node.delta == null)) return false;
  return nodes.allSatisfyInSelection(
    selection.normalized,
    (delta) => delta.isNotEmpty &&
        delta.everyAttributes((attr) => attr[attribute] == true),
  );
}
