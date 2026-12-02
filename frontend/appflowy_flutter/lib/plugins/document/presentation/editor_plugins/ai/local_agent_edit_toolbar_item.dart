import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/plugins/ai_chat/presentation/local_agent_edit_dialog.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/base/toolbar_extension.dart';
import 'package:appflowy/plugins/document/presentation/editor_style.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/mobile_toolbar_v3/aa_menu/_toolbar_theme.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/mobile_toolbar_v3/appflowy_mobile_toolbar_item.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

const _localAgentEditToolbarItemId = 'appflowy.editor.local_agent_edit';

final ToolbarItem localAgentEditToolbarItem = ToolbarItem(
  id: _localAgentEditToolbarItemId,
  group: 0,
  isActive: (editorState) =>
      onlyShowInTextType(editorState) && notShowInTable(editorState),
  builder: (context, editorState, _, __, tooltipBuilder) {
    final theme = AppFlowyTheme.of(context);
    final label = 'agentEdit.title'.tr();
    final child = FlowyIconButton(
      width: 36,
      height: 32,
      hoverColor: EditorStyleCustomizer.toolbarHoverColor(context),
      icon: FlowySvg(
        FlowySvgs.toolbar_ai_writer_m,
        size: const Size.square(20),
        color: theme.iconColorScheme.primary,
      ),
      onPressed: () => _showLocalAgentEdit(context, editorState),
    );
    return tooltipBuilder?.call(
          context,
          _localAgentEditToolbarItemId,
          label,
          child,
        ) ??
        child;
  },
);

final AppFlowyMobileToolbarItem localAgentEditMobileToolbarItem =
    AppFlowyMobileToolbarItem(
  itemBuilder: (context, editorState, _, __, ___) =>
      AppFlowyMobileToolbarIconItem(
    editorState: editorState,
    iconBuilder: (context) => Semantics(
      label: 'agentEdit.title'.tr(),
      child: FlowySvg(
        FlowySvgs.toolbar_ai_writer_m,
        color: ToolbarColorExtension.of(context).toolbarItemIconColor,
      ),
    ),
    onTap: () => _showLocalAgentEdit(context, editorState),
  ),
);

Future<void> _showLocalAgentEdit(
  BuildContext context,
  EditorState editorState,
) async {
  keepEditorFocusNotifier.increase();
  try {
    await LocalAgentEditDialog.show(
      context,
      documentBloc: context.read<DocumentBloc>(),
      editorState: editorState,
    );
  } finally {
    keepEditorFocusNotifier.decrease();
  }
}
