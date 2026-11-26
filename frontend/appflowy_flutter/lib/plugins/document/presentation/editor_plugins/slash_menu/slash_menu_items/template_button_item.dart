import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/base/selectable_svg_widget.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

import 'slash_menu_item_builder.dart';

SelectionMenuItem templateButtonSlashMenuItem = SelectionMenuItem.node(
  getName: () => 'notionTemplateButton.menuName'.tr(),
  keywords: const ['button', 'template button', 'button block'],
  nodeBuilder: (_, __) => templateButtonNode(
    label: 'notionTemplateButton.defaultLabel'.tr(),
  ),
  replace: (_, node) => node.delta?.isEmpty ?? false,
  updateSelection: (editorState, path, __, ___) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final state = editorState.getNodeAtPath(path)?.key.currentState;
      if (state is TemplateButtonBlockComponentWidgetState) {
        state.showEditingDialog();
      }
    });
    return null;
  },
  nameBuilder: slashMenuItemNameBuilder,
  iconBuilder: (editorState, isSelected, style) => SelectableSvgWidget(
    data: FlowySvgs.add_s,
    isSelected: isSelected,
    style: style,
  ),
);
