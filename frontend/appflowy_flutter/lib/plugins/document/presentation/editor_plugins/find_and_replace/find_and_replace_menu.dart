import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

class FindAndReplaceMenuWidget extends StatefulWidget {
  const FindAndReplaceMenuWidget({
    super.key,
    required this.onDismiss,
    required this.editorState,
    required this.showReplaceMenu,
  });

  final EditorState editorState;
  final VoidCallback onDismiss;

  /// Whether to show the replace menu initially
  final bool showReplaceMenu;

  @override
  State<FindAndReplaceMenuWidget> createState() =>
      _FindAndReplaceMenuWidgetState();
}

class _FindAndReplaceMenuWidgetState extends State<FindAndReplaceMenuWidget> {
  late bool showReplaceMenu = widget.showReplaceMenu;

  final findFocusNode = FocusNode();
  final replaceFocusNode = FocusNode();

  late SearchServiceV3 searchService = SearchServiceV3(
    editorState: widget.editorState,
  );

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (widget.showReplaceMenu) {
        replaceFocusNode.requestFocus();
      } else {
        findFocusNode.requestFocus();
      }
    });
  }

  @override
  void dispose() {
    findFocusNode.dispose();
    replaceFocusNode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Shortcuts(
      shortcuts: const {
        SingleActivator(LogicalKeyboardKey.escape): DismissIntent(),
      },
      child: Actions(
        actions: {
          DismissIntent: CallbackAction<DismissIntent>(
            onInvoke: (t) => widget.onDismiss.call(),
          ),
        },
        child: TextFieldTapRegion(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: EdgeInsets.symmetric(
                  vertical: AppFlowyTheme.of(context).spacing.xs,
                ),
                child: FindMenu(
                  onDismiss: widget.onDismiss,
                  editorState: widget.editorState,
                  searchService: searchService,
                  focusNode: findFocusNode,
                  showReplaceMenu: showReplaceMenu,
                  onToggleShowReplace: () => setState(() {
                    showReplaceMenu = !showReplaceMenu;
                  }),
                ),
              ),
              if (showReplaceMenu)
                Padding(
                  padding: EdgeInsets.only(
                    bottom: AppFlowyTheme.of(context).spacing.xs,
                  ),
                  child: ReplaceMenu(
                    editorState: widget.editorState,
                    searchService: searchService,
                    focusNode: replaceFocusNode,
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class FindMenu extends StatefulWidget {
  const FindMenu({
    super.key,
    required this.editorState,
    required this.searchService,
    required this.showReplaceMenu,
    required this.focusNode,
    required this.onDismiss,
    required this.onToggleShowReplace,
  });

  final EditorState editorState;
  final SearchServiceV3 searchService;

  final bool showReplaceMenu;
  final FocusNode focusNode;

  final VoidCallback onDismiss;
  final void Function() onToggleShowReplace;

  @override
  State<FindMenu> createState() => _FindMenuState();
}

class _FindMenuState extends State<FindMenu> {
  final textController = TextEditingController();

  bool caseSensitive = false;

  @override
  void initState() {
    super.initState();

    widget.searchService.matchWrappers.addListener(_setState);
    widget.searchService.currentSelectedIndex.addListener(_setState);

    textController.addListener(_searchPattern);
  }

  @override
  void dispose() {
    widget.searchService.matchWrappers.removeListener(_setState);
    widget.searchService.currentSelectedIndex.removeListener(_setState);
    widget.searchService.dispose();
    textController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final compact = constraints.maxWidth < 480;
        return compact
            ? _buildCompactMenu(context)
            : _buildWideMenu(context);
      },
    );
  }

  Widget _buildWideMenu(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    return Row(
      children: [
        _FindAndReplaceIcon(
          compact: false,
          icon: widget.showReplaceMenu
              ? FlowySvgs.drop_menu_show_s
              : FlowySvgs.drop_menu_hide_s,
          tooltipText: (widget.showReplaceMenu
                  ? 'findAndReplace.hideReplace'
                  : 'findAndReplace.showReplace')
              .tr(),
          onPressed: widget.onToggleShowReplace,
        ),
        SizedBox(width: theme.spacing.xs),
        Expanded(child: _buildFindInput(context)),
        SizedBox(width: theme.spacing.s),
        SizedBox(width: 92, child: _buildMatchCount(context)),
        _FindAndReplaceIcon(
          compact: false,
          icon: FlowySvgs.text_s,
          tooltipText: LocaleKeys.findAndReplace_caseSensitive.tr(),
          onPressed: _toggleCaseSensitive,
          isSelected: caseSensitive,
        ),
        _FindAndReplaceIcon(
          compact: false,
          onPressed: () => widget.searchService.navigateToMatch(moveUp: true),
          icon: FlowySvgs.arrow_up_s,
          tooltipText: LocaleKeys.findAndReplace_previousMatch.tr(),
        ),
        _FindAndReplaceIcon(
          compact: false,
          onPressed: () => widget.searchService.navigateToMatch(),
          icon: FlowySvgs.arrow_down_s,
          tooltipText: LocaleKeys.findAndReplace_nextMatch.tr(),
        ),
        _FindAndReplaceIcon(
          compact: false,
          onPressed: widget.onDismiss,
          icon: FlowySvgs.close_s,
          tooltipText: LocaleKeys.findAndReplace_close.tr(),
        ),
      ],
    );
  }

  Widget _buildCompactMenu(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            _FindAndReplaceIcon(
              compact: true,
              icon: widget.showReplaceMenu
                  ? FlowySvgs.drop_menu_show_s
                  : FlowySvgs.drop_menu_hide_s,
              tooltipText: (widget.showReplaceMenu
                      ? 'findAndReplace.hideReplace'
                      : 'findAndReplace.showReplace')
                  .tr(),
              onPressed: widget.onToggleShowReplace,
            ),
            SizedBox(width: theme.spacing.xs),
            Expanded(child: _buildFindInput(context)),
            _FindAndReplaceIcon(
              compact: true,
              onPressed: widget.onDismiss,
              icon: FlowySvgs.close_s,
              tooltipText: LocaleKeys.findAndReplace_close.tr(),
            ),
          ],
        ),
        SizedBox(height: theme.spacing.xs),
        Row(
          children: [
            Expanded(child: _buildMatchCount(context)),
            _FindAndReplaceIcon(
              compact: true,
              icon: FlowySvgs.text_s,
              tooltipText: LocaleKeys.findAndReplace_caseSensitive.tr(),
              onPressed: _toggleCaseSensitive,
              isSelected: caseSensitive,
            ),
            _FindAndReplaceIcon(
              compact: true,
              onPressed: () => widget.searchService.navigateToMatch(moveUp: true),
              icon: FlowySvgs.arrow_up_s,
              tooltipText: LocaleKeys.findAndReplace_previousMatch.tr(),
            ),
            _FindAndReplaceIcon(
              compact: true,
              onPressed: () => widget.searchService.navigateToMatch(),
              icon: FlowySvgs.arrow_down_s,
              tooltipText: LocaleKeys.findAndReplace_nextMatch.tr(),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildFindInput(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    return SizedBox(
      height: 44,
      child: TextField(
        key: const Key('findTextField'),
        focusNode: widget.focusNode,
        controller: textController,
        style: theme.textStyle.body.standard(
          color: theme.textColorScheme.primary,
        ),
        cursorColor: theme.borderColorScheme.themeThick,
        textInputAction: TextInputAction.search,
        onSubmitted: (_) {
          widget.searchService.navigateToMatch();
          Future.delayed(const Duration(milliseconds: 50), () {
            if (mounted) widget.focusNode.requestFocus();
          });
        },
        decoration: _buildInputDecoration(
          context,
          LocaleKeys.findAndReplace_find.tr(),
        ),
      ),
    );
  }

  Widget _buildMatchCount(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    final matches = widget.searchService.matchWrappers.value;
    final text = matches.isEmpty
        ? LocaleKeys.findAndReplace_noResult.tr()
        : 'findAndReplace.matchCount'.tr(
            namedArgs: {
              'current': '${widget.searchService.selectedIndex + 1}',
              'total': '${matches.length}',
            },
          );
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: Text(
        text,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: theme.textStyle.caption.standard(
          color: theme.textColorScheme.tertiary,
        ),
      ),
    );
  }

  void _toggleCaseSensitive() {
    setState(() {
      caseSensitive = !caseSensitive;
      widget.searchService.caseSensitive = caseSensitive;
    });
    widget.searchService.findAndHighlight(textController.text);
  }

  void _searchPattern() {
    widget.searchService.findAndHighlight(textController.text);
    _setState();
  }

  void _setState() {
    if (mounted) setState(() {});
  }
}

class ReplaceMenu extends StatefulWidget {
  const ReplaceMenu({
    super.key,
    required this.editorState,
    required this.searchService,
    required this.focusNode,
  });

  final EditorState editorState;
  final SearchServiceV3 searchService;

  final FocusNode focusNode;

  @override
  State<ReplaceMenu> createState() => _ReplaceMenuState();
}

class _ReplaceMenuState extends State<ReplaceMenu> {
  final textController = TextEditingController();

  @override
  void dispose() {
    textController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final compact = constraints.maxWidth < 480;
        final theme = AppFlowyTheme.of(context);
        final leadingWidth = (compact ? 44.0 : 32.0) + theme.spacing.xs;
        return Row(
          children: [
            SizedBox(width: leadingWidth),
            Expanded(
              child: SizedBox(
                height: compact ? 44 : 40,
                child: TextField(
                  key: const Key('replaceTextField'),
                  focusNode: widget.focusNode,
                  controller: textController,
                  style: theme.textStyle.body.standard(
                    color: theme.textColorScheme.primary,
                  ),
                  cursorColor: theme.borderColorScheme.themeThick,
                  textInputAction: TextInputAction.done,
                  onSubmitted: (_) {
                    _replaceSelectedWord();
                    Future.delayed(const Duration(milliseconds: 50), () {
                      if (mounted) widget.focusNode.requestFocus();
                    });
                  },
                  decoration: _buildInputDecoration(
                    context,
                    LocaleKeys.findAndReplace_replace.tr(),
                  ),
                ),
              ),
            ),
            _FindAndReplaceIcon(
              compact: compact,
              onPressed: _replaceSelectedWord,
              iconBuilder: (context) => Icon(
                Icons.find_replace_outlined,
                size: 16,
                color: AppFlowyTheme.of(context).iconColorScheme.primary,
              ),
              tooltipText: LocaleKeys.findAndReplace_replace.tr(),
            ),
            _FindAndReplaceIcon(
              compact: compact,
              iconBuilder: (context) => Icon(
                Icons.change_circle_outlined,
                size: 16,
                color: AppFlowyTheme.of(context).iconColorScheme.primary,
              ),
              tooltipText: LocaleKeys.findAndReplace_replaceAll.tr(),
              onPressed: () => widget.searchService.replaceAllMatches(
                textController.text,
              ),
            ),
          ],
        );
      },
    );
  }

  void _replaceSelectedWord() {
    widget.searchService.replaceSelectedWord(textController.text);
  }
}

class _FindAndReplaceIcon extends StatelessWidget {
  const _FindAndReplaceIcon({
    required this.onPressed,
    required this.tooltipText,
    this.icon,
    this.iconBuilder,
    this.isSelected,
    this.compact = false,
  });

  final VoidCallback onPressed;
  final FlowySvgData? icon;
  final WidgetBuilder? iconBuilder;
  final String tooltipText;
  final bool? isSelected;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    final iconColor = theme.iconColorScheme.primary;
    return FlowyIconButton(
      width: compact ? 44 : 32,
      height: compact ? 44 : 32,
      onPressed: onPressed,
      icon: iconBuilder?.call(context) ??
          (icon != null
              ? FlowySvg(icon!, color: iconColor)
              : Icon(Icons.circle_outlined, color: iconColor)),
      tooltipText: tooltipText,
      isSelected: isSelected,
      iconColorOnHover: theme.textColorScheme.primary,
    );
  }
}

InputDecoration _buildInputDecoration(BuildContext context, String hintText) {
  final theme = AppFlowyTheme.of(context);
  final defaultBorder = UnderlineInputBorder(
    borderSide: BorderSide(color: theme.borderColorScheme.secondary),
  );
  return InputDecoration(
    isDense: true,
    contentPadding: EdgeInsetsDirectional.symmetric(
      horizontal: theme.spacing.s,
      vertical: theme.spacing.s,
    ),
    border: defaultBorder,
    enabledBorder: defaultBorder,
    focusedBorder: UnderlineInputBorder(
      borderSide: BorderSide(color: theme.borderColorScheme.themeThick),
    ),
    hintText: hintText,
    hintStyle: theme.textStyle.body.standard(
      color: theme.textColorScheme.tertiary,
    ),
  );
}
