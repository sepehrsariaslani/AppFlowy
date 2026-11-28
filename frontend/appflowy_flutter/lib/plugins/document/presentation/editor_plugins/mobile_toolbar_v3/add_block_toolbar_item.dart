import 'dart:async';

import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/mobile/presentation/base/type_option_menu_item.dart';
import 'package:appflowy/mobile/presentation/selection_menu/slash_search.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:appflowy/mobile/presentation/bottom_sheet/bottom_sheet.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy/startup/tasks/app_widget.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

import 'add_block_menu_item_builder.dart';

@visibleForTesting
const addBlockToolbarItemKey = ValueKey('add_block_toolbar_item');

final addBlockToolbarItem = AppFlowyMobileToolbarItem(
  itemBuilder: (context, editorState, service, __, onAction) {
    return AppFlowyMobileToolbarIconItem(
      key: addBlockToolbarItemKey,
      editorState: editorState,
      icon: FlowySvgs.m_toolbar_add_m,
      onTap: () {
        final selection = editorState.selection;
        if (selection == null || editorState.isDisposed || !editorState.editable) return;
        service.closeKeyboard();

        // delay to wait the keyboard closed.
        Future.delayed(const Duration(milliseconds: 100), () async {
          if (editorState.isDisposed || !editorState.editable) return;
          final rootContext = AppGlobals.rootNavKey.currentContext;
          if (rootContext == null || !rootContext.mounted) return;
          unawaited(
            editorState.updateSelectionWithReason(
              selection,
              extraInfo: {
                selectionExtraInfoDisableMobileToolbarKey: true,
                selectionExtraInfoDisableFloatingToolbar: true,
                selectionExtraInfoDoNotAttachTextService: true,
              },
            ),
          );
          keepEditorFocusNotifier.increase();
          try {
            final didAddBlock = await showAddBlockMenu(
              rootContext,
              editorState: editorState,
              selection: selection,
            );
            if (didAddBlock != true && !editorState.isDisposed) {
              unawaited(editorState.updateSelectionWithReason(selection));
            }
          } finally {
            keepEditorFocusNotifier.decrease();
          }
        });
      },
    );
  },
);

Future<bool?> showAddBlockMenu(
  BuildContext context, {
  required EditorState editorState,
  required Selection selection,
}) async =>
    showMobileBottomSheet<bool>(
      context,
      showHeader: true,
      showDragHandle: true,
      showCloseButton: true,
      title: LocaleKeys.button_add.tr(),
      backgroundColor: Theme.of(context).colorScheme.surface,
      initialChildSize: .72,
      minChildSize: .48,
      maxChildSize: .92,
      enableDraggableScrollable: true,
      builder: (_) => Padding(
        padding: const EdgeInsetsDirectional.fromSTEB(12, 8, 12, 20),
        child: AddBlockMenu(selection: selection, editorState: editorState),
      ),
    );

class AddBlockMenu extends StatefulWidget {
  const AddBlockMenu({super.key, required this.selection, required this.editorState});
  final Selection selection;
  final EditorState editorState;
  @override
  State<AddBlockMenu> createState() => _AddBlockMenuState();
}

class _AddBlockMenuState extends State<AddBlockMenu> {
  final _query = TextEditingController();
  bool _invoked = false;
  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final values = AddBlockMenuItemBuilder(
      editorState: widget.editorState, selection: widget.selection,
    ).buildTypeOptionMenuItemValues(context).where((item) =>
      matchesSlashSearch(_query.text, [item.text, item.value,
        if (item.value.startsWith('database.')) ...['دیتابیس', 'پایگاه داده', 'database'],
      ])).toList();
    final databases = values.where((item) => item.value.startsWith('database.')).toList();
    final blocks = values.where((item) => !item.value.startsWith('database.')).toList();
    final colors = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        TextField(
          controller: _query,
          onChanged: (_) => setState(() {}),
          decoration: InputDecoration(
            isDense: true,
            prefixIcon: const Icon(Icons.search, size: 20),
            hintText: 'notionUi.searchBlocks'.tr(),
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
            suffixIcon: _query.text.isEmpty ? null : IconButton(
              tooltip: 'notionUi.clearSearch'.tr(),
              onPressed: () => setState(_query.clear),
              icon: const Icon(Icons.close, size: 18),
            ),
          ),
        ),
        const SizedBox(height: 12),
        if (databases.isNotEmpty) ...[
          _section('notionUi.databaseSection'.tr(), databases),
          const Divider(height: 16),
        ],
        if (blocks.isNotEmpty) _section('notionUi.blockSection'.tr(), blocks),
        if (values.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 24),
            child: Text(LocaleKeys.inlineActions_noResults.tr(),
              textAlign: TextAlign.center,
              style: TextStyle(color: colors.onSurfaceVariant)),
          ),
      ],
    );
  }

  Widget _section(String label, List<TypeOptionMenuItemValue<String>> items) {
    final colors = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(8, 6, 8, 4),
          child: Text(label, style: TextStyle(
            fontSize: 12, fontWeight: FontWeight.w600, color: colors.onSurfaceVariant,
          )),
        ),
        for (final item in items)
          ListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 8),
            minTileHeight: 48,
            horizontalTitleGap: 12,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
            leading: Container(
              width: 34, height: 34,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: colors.surfaceContainerLow,
                borderRadius: BorderRadius.circular(6),
                border: Border.all(color: colors.outlineVariant),
              ),
              child: FlowySvg(item.icon, size: const Size.square(20), color: colors.onSurface),
            ),
            title: Text(item.text, style: const TextStyle(fontSize: 14)),
            onTap: () {
              if (_invoked || widget.editorState.isDisposed || !widget.editorState.editable) return;
              _invoked = true;
              item.onTap(context, item.value);
            },
          ),
      ],
    );
  }
}
