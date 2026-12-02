import 'package:appflowy/plugins/ai_chat/presentation/local_agent_edit_dialog.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

import 'slash_menu_item_builder.dart';

SelectionMenuItem localAgentEditSlashMenuItem(DocumentBloc documentBloc) {
  return SelectionMenuItem(
    getName: 'agentEdit.menuName'.tr,
    keywords: const ['edit', 'rewrite', 'agent', 'ai'],
    handler: (editorState, _, context) async {
      if (!context.mounted) return;
      await LocalAgentEditDialog.show(
        context,
        documentBloc: documentBloc,
        editorState: editorState,
      );
    },
    nameBuilder: slashMenuItemNameBuilder,
    icon: (_, isSelected, style) => Icon(
      Icons.auto_fix_high_outlined,
      size: 18,
      color: isSelected
          ? style.selectionMenuItemSelectedIconColor
          : style.selectionMenuItemIconColor,
    ),
  );
}
