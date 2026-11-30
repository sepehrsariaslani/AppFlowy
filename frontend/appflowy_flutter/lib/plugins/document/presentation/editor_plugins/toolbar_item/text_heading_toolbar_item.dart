import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/shortcuts/notion_block_shortcuts.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy/plugins/document/presentation/editor_style.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';

import 'toolbar_id_enum.dart';

final ToolbarItem customTextHeadingItem = ToolbarItem(
  id: ToolbarId.textHeading.id,
  group: 1,
  isActive: (state) =>
      notionConvertibleNodes(state).isNotEmpty && notShowInTable(state),
  builder: (
    context,
    editorState,
    highlightColor,
    iconColor,
    tooltipBuilder,
  ) {
    return TextHeadingActionList(
      editorState: editorState,
      tooltipBuilder: tooltipBuilder,
    );
  },
);

class TextHeadingActionList extends StatefulWidget {
  const TextHeadingActionList({
    super.key,
    required this.editorState,
    this.tooltipBuilder,
  });

  final EditorState editorState;
  final ToolbarTooltipBuilder? tooltipBuilder;

  @override
  State<TextHeadingActionList> createState() => _TextHeadingActionListState();
}

class _TextHeadingActionListState extends State<TextHeadingActionList> {
  final popoverController = PopoverController();

  bool _focusHeld = false;
  bool _disposing = false;
  Selection? _selectionAtOpen;
  List<String> _idsAtOpen = const [];

  void _releaseFocus() {
    if (_focusHeld) {
      _focusHeld = false;
      keepEditorFocusNotifier.decrease();
    }
  }

  @override
  void dispose() {
    _disposing = true;
    popoverController.close();
    _releaseFocus();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AppFlowyPopover(
      controller: popoverController,
      triggerActions: PopoverTriggerFlags.none,
      direction: Directionality.of(context) == TextDirection.rtl
          ? PopoverDirection.bottomWithRightAligned
          : PopoverDirection.bottomWithLeftAligned,
      offset: const Offset(0, 2),
      constraints: BoxConstraints(
        maxWidth: 260,
        maxHeight: MediaQuery.sizeOf(context).height * .65,
      ),
      onOpen: () {
        if (!_focusHeld) {
          keepEditorFocusNotifier.increase();
          _focusHeld = true;
        }
        if (mounted && !_disposing) setState(() {});
      },
      onClose: () {
        _releaseFocus();
        _selectionAtOpen = null;
        _idsAtOpen = const [];
        if (mounted && !_disposing) setState(() {});
      },
      popupBuilder: buildPopoverContent,
      child: buildChild(context),
    );
  }

  void showPopover() {
    final nodes = notionConvertibleNodes(widget.editorState);
    if (nodes.isEmpty) return;
    if (_focusHeld) {
      popoverController.close();
      return;
    }
    _selectionAtOpen = widget.editorState.selection;
    _idsAtOpen = nodes.map((node) => node.id).toList(growable: false);
    popoverController.show();
  }

  bool _hasOriginalSelection() {
    final state = widget.editorState;
    if (state.selection != _selectionAtOpen) return false;
    final nodes = notionConvertibleNodes(state);
    if (nodes.length != _idsAtOpen.length || nodes.isEmpty) return false;
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].id != _idsAtOpen[i]) return false;
    }
    return true;
  }

  Widget buildChild(BuildContext context) {
    final iconColor = AppFlowyTheme.of(context).iconColorScheme.primary;
    final command = getSelectingCommand();
    final child = FlowyIconButton(
      width: 48,
      height: 32,
      isSelected: _focusHeld,
      hoverColor: EditorStyleCustomizer.toolbarHoverColor(context),
      icon: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          FlowySvg(
            command?.svg ?? FlowySvgs.toolbar_text_format_m,
            size: const Size.square(20),
            color: iconColor,
          ),
          const HSpace(4),
          FlowySvg(
            FlowySvgs.toolbar_arrow_down_m,
            size: const Size(12, 20),
            color: iconColor,
          ),
        ],
      ),
      onPressed: showPopover,
    );
    return widget.tooltipBuilder?.call(
          context,
          ToolbarId.textHeading.id,
          LocaleKeys.document_toolbar_textSize.tr(),
          child,
        ) ?? child;
  }

  Widget buildPopoverContent(BuildContext context) {
    final selectingCommand = getSelectingCommand();
    final colors = Theme.of(context).colorScheme;
    return SizedBox(
      width: 240,
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final command in TextHeadingCommand.values)
              Semantics(
                selected: selectingCommand == command,
                button: true,
                child: FlowyButton(
                  leftIconSize: const Size.square(16),
                  leftIcon: FlowySvg(command.svg),
                  iconPadding: 8,
                  text: FlowyText(
                    command.title,
                    fontSize: 13,
                    figmaLineHeight: 18,
                  ),
                  rightIcon: selectingCommand == command
                      ? FlowySvg(
                          FlowySvgs.toolbar_check_m,
                          color: colors.onSurface,
                        )
                      : null,
                  onTap: () {
                    if (_hasOriginalSelection()) {
                      command.onExecute(widget.editorState);
                    }
                    popoverController.close();
                  },
                ),
              ),
          ],
        ),
      ),
    );
  }

  TextHeadingCommand? getSelectingCommand() {
    final index = notionSelectedBlockType(widget.editorState);
    return index == null ? null : TextHeadingCommand.values[index];
  }
}

enum TextHeadingCommand {
  text(FlowySvgs.type_text_m),
  h1(FlowySvgs.type_h1_m),
  h2(FlowySvgs.type_h2_m),
  h3(FlowySvgs.type_h3_m),
  todo(FlowySvgs.slash_menu_icon_checkbox_s),
  bullet(FlowySvgs.slash_menu_icon_bulleted_list_s),
  numbered(FlowySvgs.slash_menu_icon_numbered_list_s),
  toggle(FlowySvgs.slash_menu_icon_toggle_s),
  code(FlowySvgs.slash_menu_icon_code_block_s),
  quote(FlowySvgs.slash_menu_icon_quote_s);

  const TextHeadingCommand(this.svg);

  final FlowySvgData svg;

  String get title => switch (this) {
    text => AppFlowyEditorL10n.current.text,
    h1 => LocaleKeys.document_toolbar_h1.tr(),
    h2 => LocaleKeys.document_toolbar_h2.tr(),
    h3 => LocaleKeys.document_toolbar_h3.tr(),
    todo => LocaleKeys.editor_checkbox.tr(),
    bullet => LocaleKeys.document_slashMenu_name_bulletedList.tr(),
    numbered => LocaleKeys.document_slashMenu_name_numberedList.tr(),
    toggle => LocaleKeys.document_slashMenu_name_toggleList.tr(),
    code => LocaleKeys.document_slashMenu_name_code.tr(),
    quote => LocaleKeys.document_slashMenu_name_quote.tr(),
  };

  void onExecute(EditorState state) {
    applyNotionBlockShortcut(state, index);
  }
}

void formatNodeToText(EditorState editorState) {
  final selection = editorState.selection!;
  final node = editorState.getNodeAtPath(selection.start.path)!;
  final delta = (node.delta ?? Delta()).toJson();
  editorState.formatNode(
    selection,
    (node) => node.copyWith(
      type: ParagraphBlockKeys.type,
      attributes: {
        blockComponentDelta: delta,
        blockComponentBackgroundColor:
            node.attributes[blockComponentBackgroundColor],
        blockComponentTextDirection:
            node.attributes[blockComponentTextDirection],
      },
    ),
  );
}
