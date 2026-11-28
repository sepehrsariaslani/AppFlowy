import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/workspace/application/command_palette/command_palette_bloc.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/style_widget/text_field.dart';
import 'package:flowy_infra_ui/widget/flowy_tooltip.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class SearchField extends StatefulWidget {
  const SearchField({super.key, this.query, this.isLoading = false, this.onPaletteKey});

  final String? query;
  final bool isLoading;
  final bool Function(LogicalKeyboardKey key, String text)? onPaletteKey;

  @override
  State<SearchField> createState() => _SearchFieldState();
}

class _SearchFieldState extends State<SearchField> {
  late final FocusNode focusNode;
  late final TextEditingController controller;

  @override
  void initState() {
    super.initState();
    controller = TextEditingController(text: widget.query);
    focusNode = FocusNode(onKeyEvent: _handleKeyEvent);
    focusNode.requestFocus();
    // Update the text selection after the first frame
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      controller.selection = TextSelection(
        baseOffset: 0,
        extentOffset: controller.text.length,
      );
    });
  }

  KeyEventResult _handleKeyEvent(FocusNode node, KeyEvent event) {
    final composing = controller.value.composing;
    if (composing.isValid && !composing.isCollapsed) return KeyEventResult.ignored;
    if (node.hasFocus && event is KeyDownEvent &&
        widget.onPaletteKey?.call(event.logicalKey, controller.text) == true) {
      return KeyEventResult.handled;
    }
    if (node.hasFocus &&
        event is KeyDownEvent &&
        event.logicalKey == LogicalKeyboardKey.arrowDown) {
      node.nextFocus();
      return KeyEventResult.handled;
    }
    return KeyEventResult.ignored;
  }

  @override
  void dispose() {
    focusNode.dispose();
    controller.dispose();
    super.dispose();
  }

  @override
  void didUpdateWidget(covariant SearchField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.query != oldWidget.query && widget.query == null) {
      controller.clear();
    } else if (widget.query == '>' && controller.text.trim().isEmpty) {
      controller.value = const TextEditingValue(text: '>', selection: TextSelection.collapsed(offset: 1));
      focusNode.requestFocus();
    }
  }

  Widget _buildSuffixIcon(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    return Padding(
      padding: EdgeInsetsDirectional.only(start: theme.spacing.m, end: theme.spacing.l),
      child: FlowyTooltip(
        message: LocaleKeys.commandPalette_clearSearchTooltip.tr(),
        child: MouseRegion(
          cursor: SystemMouseCursors.click,
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: _clearSearch,
            child: SizedBox.square(
              dimension: 28,
              child: Center(
                child: FlowySvg(
                  FlowySvgs.search_clear_m,
                  color: AppFlowyTheme.of(context).iconColorScheme.tertiary,
                  size: const Size.square(20),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    final radius = BorderRadius.circular(6);
    final workspace =
        context.read<UserWorkspaceBloc?>()?.state.currentWorkspace;

    return Container(
      constraints: const BoxConstraints(minHeight: 42),
      margin: EdgeInsets.only(bottom: theme.spacing.m),
      child: ValueListenableBuilder<TextEditingValue>(
        valueListenable: controller,
        builder: (context, value, _) {
          final hasText = value.text.trim().isNotEmpty;
          return FlowyTextField(
            focusNode: focusNode,
            controller: controller,
            textStyle: theme.textStyle.body
                .standard(color: theme.textColorScheme.primary).copyWith(fontSize: 16),
            decoration: InputDecoration(
              contentPadding:
                  EdgeInsets.symmetric(vertical: 11, horizontal: 12),
              enabledBorder: OutlineInputBorder(
                borderSide: BorderSide(color: theme.borderColorScheme.primary),
                borderRadius: radius,
              ),
              isDense: false,
              hintText: LocaleKeys.search_searchFieldHint
                  .tr(args: [workspace?.name ?? '']),
              hintStyle: theme.textStyle.body
                  .standard(color: theme.textColorScheme.tertiary).copyWith(fontSize: 16),
              hintMaxLines: 1,
              counterText: "",
              focusedBorder: OutlineInputBorder(
                borderRadius: radius,
                borderSide:
                    BorderSide(color: theme.borderColorScheme.themeThick),
              ),
              prefixIcon: Padding(
                padding: const EdgeInsetsDirectional.only(start: 10, end: 6),
                child: FlowySvg(
                  FlowySvgs.search_icon_m,
                  color: theme.iconColorScheme.secondary,
                  size: Size.square(20),
                ),
              ),
              prefixIconConstraints: BoxConstraints.loose(Size(40, 20)),
              suffixIconConstraints:
                  hasText ? BoxConstraints.loose(Size(48, 28)) : null,
              suffixIcon: hasText ? _buildSuffixIcon(context) : null,
            ),
            onChanged: (value) {
              if (controller.value.isComposingRangeValid && !controller.value.composing.isCollapsed) return;
              context.read<CommandPaletteBloc>().add(CommandPaletteEvent.searchChanged(search: value));
            },
          );
        },
      ),
    );
  }

  void _clearSearch() {
    controller.clear();
    context
        .read<CommandPaletteBloc>()
        .add(const CommandPaletteEvent.clearSearch());
    focusNode.requestFocus();
  }
}
