import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/base/selectable_item_list_menu.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/base/string_extension.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/code_block/code_language_screen.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
// ignore: implementation_imports
import 'package:appflowy_editor/src/flutter/scrollable_positioned_list/scrollable_positioned_list.dart';
import 'package:appflowy_editor_plugins/appflowy_editor_plugins.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:universal_platform/universal_platform.dart';

import 'code_language_search.dart';

CodeBlockLanguagePickerBuilder codeBlockLanguagePickerBuilder = (
  editorState,
  supportedLanguages,
  onLanguageSelected, {
  selectedLanguage,
  onMenuClose,
  onMenuOpen,
}) =>
    CodeBlockLanguageSelector(
      editorState: editorState,
      language: selectedLanguage,
      supportedLanguages: supportedLanguages,
      onLanguageSelected: onLanguageSelected,
      onMenuClose: onMenuClose,
      onMenuOpen: onMenuOpen,
    );

class CodeBlockLanguageSelector extends StatefulWidget {
  const CodeBlockLanguageSelector({
    super.key,
    required this.editorState,
    required this.supportedLanguages,
    this.language,
    required this.onLanguageSelected,
    this.onMenuOpen,
    this.onMenuClose,
  });

  final EditorState editorState;
  final List<String> supportedLanguages;
  final String? language;
  final void Function(String) onLanguageSelected;
  final VoidCallback? onMenuOpen;
  final VoidCallback? onMenuClose;

  @override
  State<CodeBlockLanguageSelector> createState() =>
      _CodeBlockLanguageSelectorState();
}

class _CodeBlockLanguageSelectorState extends State<CodeBlockLanguageSelector> {
  final controller = PopoverController();

  @override
  void dispose() {
    controller.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<bool>(
      valueListenable: widget.editorState.editableNotifier,
      builder: (context, editable, _) => _buildSelector(context, editable),
    );
  }

  Widget _buildSelector(BuildContext context, bool editable) {
    Widget child = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4.0, vertical: 4.0),
          child: FlowyTextButton(
            widget.language?.capitalize() ??
                LocaleKeys.document_codeBlock_language_auto.tr(),
            constraints: const BoxConstraints(minWidth: 50),
            fontColor: AFThemeExtension.of(context).onBackground,
            padding: const EdgeInsets.symmetric(horizontal: 6.0, vertical: 4),
            fillColor: Colors.transparent,
            hoverColor: Theme.of(context).colorScheme.secondaryContainer,
            onPressed: () async {
              if (!editable || widget.editorState.isDisposed ||
                  !widget.editorState.editable) {
                return;
              }
              if (UniversalPlatform.isMobile) {
                final language = await context.push<String>(
                  MobileCodeLanguagePickerScreen.routeName,
                  extra: CodeLanguagePickerArguments(
                    languages: List.of(widget.supportedLanguages),
                    selectedLanguage: widget.language,
                  ),
                );
                if (mounted && language != null && !widget.editorState.isDisposed &&
                    widget.editorState.editable &&
                    widget.supportedLanguages.contains(language)) {
                  widget.onLanguageSelected(language);
                }
              }
            },
          ),
        ),
      ],
    );

    if (UniversalPlatform.isDesktopOrWeb && editable) {
      child = AppFlowyPopover(
        controller: controller,
        direction: Directionality.of(context) == TextDirection.rtl
            ? PopoverDirection.bottomWithRightAligned
            : PopoverDirection.bottomWithLeftAligned,
        onOpen: widget.onMenuOpen,
        constraints: const BoxConstraints(maxHeight: 300, maxWidth: 200),
        onClose: widget.onMenuClose,
        popupBuilder: (_) => _LanguageSelectionPopover(
          editorState: widget.editorState,
          language: widget.language,
          supportedLanguages: widget.supportedLanguages,
          onLanguageSelected: (language) {
            if (mounted && !widget.editorState.isDisposed &&
                widget.editorState.editable &&
                widget.supportedLanguages.contains(language)) {
              widget.onLanguageSelected(language);
            }
            controller.close();
          },
        ),
        child: child,
      );
    }

    return child;
  }
}

class _LanguageSelectionPopover extends StatefulWidget {
  const _LanguageSelectionPopover({
    required this.editorState,
    required this.language,
    required this.supportedLanguages,
    required this.onLanguageSelected,
  });

  final EditorState editorState;
  final String? language;
  final List<String> supportedLanguages;
  final void Function(String) onLanguageSelected;

  @override
  State<_LanguageSelectionPopover> createState() =>
      _LanguageSelectionPopoverState();
}

class _LanguageSelectionPopoverState extends State<_LanguageSelectionPopover> {
  final searchController = TextEditingController();
  final focusNode = FocusNode();
  late List<String> filteredLanguages = CodeLanguageSearch(
    widget.supportedLanguages,
  ).filter('');
  late int selectedIndex = CodeLanguageSearch.indexOf(
    filteredLanguages, widget.language,
  );
  final ItemScrollController languageListController = ItemScrollController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback(
      // This is a workaround because longer taps might break the
      // focus, this might be an issue with the Flutter framework.
      (_) => Future.delayed(
        const Duration(milliseconds: 100),
        () {
          if (mounted) focusNode.requestFocus();
        },
      ),
    );
  }

  @override
  void dispose() {
    focusNode.dispose();
    searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Shortcuts(
      shortcuts: const {
        SingleActivator(LogicalKeyboardKey.arrowUp):
            _DirectionIntent(AxisDirection.up),
        SingleActivator(LogicalKeyboardKey.arrowDown):
            _DirectionIntent(AxisDirection.down),
        SingleActivator(LogicalKeyboardKey.enter): ActivateIntent(),
      },
      child: Actions(
        actions: {
          _DirectionIntent: CallbackAction<_DirectionIntent>(
            onInvoke: (intent) => onArrowKey(intent.direction),
          ),
          ActivateIntent: CallbackAction<ActivateIntent>(
            onInvoke: (intent) {
              selectLanguage(selectedIndex);
              return null;
            },
          ),
        },
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            FlowyTextField(
              focusNode: focusNode,
              autoFocus: false,
              controller: searchController,
              hintText: LocaleKeys.document_codeBlock_searchLanguageHint.tr(),
              onChanged: (_) {
                setState(() {
                  filteredLanguages = CodeLanguageSearch(widget.supportedLanguages)
                      .filter(searchController.text);
                  final current = CodeLanguageSearch.indexOf(
                    filteredLanguages, widget.language,
                  );
                  selectedIndex = current >= 0 ? current
                      : filteredLanguages.isEmpty ? -1 : 0;
                });
              },
            ),
            const VSpace(8),
            if (filteredLanguages.isEmpty)
              Padding(
                padding: const EdgeInsets.all(12),
                child: FlowyText(
                  LocaleKeys.inlineActions_noResults.tr(),
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              )
            else
              Flexible(
                child: SelectableItemListMenu(
                  controller: languageListController,
                  shrinkWrap: true,
                  items: filteredLanguages.map((e) => e.capitalize()).toList(),
                  selectedIndex: selectedIndex,
                  onSelected: selectLanguage,
                ),
              ),
          ],
        ),
      ),
    );
  }

  void onArrowKey(AxisDirection direction) {
    if (filteredLanguages.isEmpty) return;
    setState(() {
      selectedIndex = CodeLanguageSearch.nextIndex(
        selectedIndex, filteredLanguages.length,
        up: direction == AxisDirection.up,
      );
    });
    if (!languageListController.isAttached || selectedIndex < 0) return;
    if (MediaQuery.of(context).disableAnimations) {
      languageListController.jumpTo(index: selectedIndex, alignment: .5);
    } else {
      languageListController.scrollTo(
        index: selectedIndex,
        alignment: .5,
        duration: const Duration(milliseconds: 150),
      );
    }
  }

  void selectLanguage(int index) {
    final value = CodeLanguageSearch.valueAt(filteredLanguages, index);
    if (value == null || widget.editorState.isDisposed ||
        !widget.editorState.editable) {
      return;
    }
    widget.onLanguageSelected(value);
  }
}

/// [ScrollIntent] is not working, so using this custom Intent
class _DirectionIntent extends Intent {
  const _DirectionIntent(this.direction);

  final AxisDirection direction;
}
