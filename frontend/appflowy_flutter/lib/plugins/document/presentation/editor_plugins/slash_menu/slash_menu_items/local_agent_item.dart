import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/ai_chat/presentation/local_agent_runner_dialog.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'slash_menu_item_builder.dart';

SelectionMenuItem localAgentSlashMenuItem(DocumentBloc documentBloc) {
  return SelectionMenuItem(
    getName: 'agentRunner.menuName'.tr,
    keywords: const ['agent', 'mcp', 'openai', 'assistant'],
    handler: (editorState, _, context) async {
      final workspaceId = context
          .read<UserWorkspaceBloc?>()
          ?.state
          .currentWorkspace
          ?.workspaceId;
      if (workspaceId == null || !context.mounted) return;
      await LocalAgentRunnerDialog.show(
        context,
        documentBloc: documentBloc,
        editorState: editorState,
        workspaceId: workspaceId,
      );
    },
    nameBuilder: slashMenuItemNameBuilder,
    icon: (_, isSelected, style) => Icon(
      Icons.smart_toy_outlined,
      size: 18,
      color: isSelected
          ? style.selectionMenuItemSelectedIconColor
          : style.selectionMenuItemIconColor,
    ),
  );
}
