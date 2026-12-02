import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

mixin AFDropDownMenuMixin {
  String get label;
}

class AFDropDownMenu<T extends AFDropDownMenuMixin> extends StatefulWidget {
  const AFDropDownMenu({
    super.key,
    required this.items,
    required this.selectedItems,
    this.onSelected,
    this.closeOnSelect,
    this.controller,
    this.isClearEnabled = true,
    this.errorText,
    this.isRequired = false,
    this.isDisabled = false,
    this.emptyLabel,
    this.clearIcon,
    this.dropdownIcon,
    this.selectedIcon,
  });

  final List<T> items;
  final List<T> selectedItems;
  final void Function(T? value)? onSelected;
  final bool? closeOnSelect;
  final AFPopoverController? controller;
  final String? errorText;
  final bool isRequired;
  final bool isDisabled;
  final bool isMultiselect = false;
  final bool isClearEnabled;
  final String? emptyLabel;
  final Widget? clearIcon;
  final Widget? dropdownIcon;
  final Widget? selectedIcon;

  @override
  State<AFDropDownMenu<T>> createState() => _AFDropDownMenuState<T>();
}

class _AFDropDownMenuState<T extends AFDropDownMenuMixin>
    extends State<AFDropDownMenu<T>> {
  late AFPopoverController controller;
  final _triggerFocus = FocusNode(debugLabel: 'AFDropdown trigger');
  bool get disabled => widget.isDisabled || widget.onSelected == null;
  bool isOpen = false;

  @override
  void initState() {
    super.initState();
    controller = widget.controller ?? AFPopoverController();
    controller.addListener(popoverListener);
    isOpen = controller.isOpen && !disabled;
    if (disabled) _closeDisabledPopover();
  }

  @override
  void didUpdateWidget(covariant AFDropDownMenu<T> oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      controller.removeListener(popoverListener);
      if (oldWidget.controller == null) controller.dispose();
      controller = widget.controller ?? AFPopoverController();
      controller.addListener(popoverListener);
    }
    isOpen = controller.isOpen && !disabled;
    if (disabled) _closeDisabledPopover();
  }

  void _closeDisabledPopover() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && disabled && controller.isOpen) controller.hide();
    });
  }

  void _dismissAndRestoreFocus() {
    if (!mounted || disabled) return;
    controller.hide();
    _triggerFocus.requestFocus();
  }

  @override
  void dispose() {
    _triggerFocus.dispose();
    controller.removeListener(popoverListener);
    if (widget.controller == null) controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);

    return LayoutBuilder(
      builder: (context, constraints) {
        // Rows and horizontal scroll views may give the trigger infinite
        // width; the menu still needs finite constraints for its flex children.
        final width = constraints.hasBoundedWidth
            ? constraints.maxWidth
            : constraints.constrainWidth(240);
        return SizedBox(
          width: width,
          child: AFPopover(
            controller: controller,
            padding: EdgeInsets.zero,
            anchor: AFAnchorAuto(targetGap: theme.spacing.xs),
            decoration: BoxDecoration(
              color: theme.surfaceColorScheme.layer01,
              borderRadius: BorderRadius.circular(theme.borderRadius.s),
              border: Border.all(color: theme.borderColorScheme.primary),
              boxShadow: theme.shadow.small,
            ),
            popover: (popoverContext) {
              if (disabled) return const SizedBox.shrink();
              return ConstrainedBox(
                constraints: BoxConstraints(
                  maxWidth: width,
                  maxHeight: 300,
                ),
                child: _DropdownPopoverContents(
                  items: widget.items,
                  onSelected: (item) {
                    if (disabled) return;
                    if ((widget.closeOnSelect == null && !widget.isMultiselect) ||
                        widget.closeOnSelect == true) {
                      _dismissAndRestoreFocus();
                    }
                    widget.onSelected?.call(item);
                  },
                  selectedItems: widget.selectedItems,
                  onDismiss: _dismissAndRestoreFocus,
                  selectedIcon: widget.selectedIcon,
                  isMultiselect: widget.isMultiselect,
                ),
              );
            },
            child: AFBaseButton(
              focusNode: _triggerFocus,
              onTap: disabled ? null : controller.toggle,
              disabled: disabled,
              borderRadius: theme.borderRadius.xs,
              padding: EdgeInsets.symmetric(
                horizontal: theme.spacing.m,
                vertical: theme.spacing.xs,
              ),
              borderColor: (_, hovering, disabled, focused) =>
                  disabled ? theme.borderColorScheme.primary
                      : isOpen || focused ? theme.borderColorScheme.themeThick
                      : hovering ? theme.borderColorScheme.primaryHover
                      : theme.borderColorScheme.primary,
              backgroundColor: (_, __, disabled) => disabled
                  ? theme.fillColorScheme.contentHover
                  : Colors.transparent,
              builder: (context, _, disabled) => ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 22),
                child: Row(
                  spacing: theme.spacing.xs,
                  children: [
                    Expanded(
                      child: _DropdownButtonContents(
                        items: widget.selectedItems,
                        isMultiselect: widget.isMultiselect,
                        isDisabled: disabled,
                        emptyLabel: widget.emptyLabel,
                      ),
                    ),
                    if (!disabled && widget.isClearEnabled &&
                        isOpen && widget.clearIcon != null)
                      widget.clearIcon!,
                    widget.dropdownIcon ?? const SizedBox.square(
                      dimension: 20,
                      child: Icon(Icons.keyboard_arrow_down, size: 16),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }

  void popoverListener() {
    if (!mounted) return;
    setState(() => isOpen = controller.isOpen && !disabled);
    if (disabled) _closeDisabledPopover();
  }
}

class _DropdownButtonContents<T extends AFDropDownMenuMixin>
    extends StatelessWidget {
  const _DropdownButtonContents({
    super.key,
    required this.items,
    this.isDisabled = false,
    this.isMultiselect = false,
    this.emptyLabel,
  });

  final List<T> items;
  final bool isMultiselect;
  final bool isDisabled;
  final String? emptyLabel;

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);

    if (isMultiselect) {
      return SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: EdgeInsets.zero,
        child: Row(
          spacing: theme.spacing.xs,
          children: [
            ...items.map((item) {
              return Container(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(theme.spacing.s),
                  color: theme.surfaceContainerColorScheme.layer02,
                ),
                padding: EdgeInsetsDirectional.fromSTEB(
                  theme.spacing.m,
                  1.0,
                  theme.spacing.s,
                  1.0,
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Flexible(
                      child: Text(
                        item.label,
                        style: theme.textStyle.body.standard(
                          color: theme.textColorScheme.primary,
                        ),
                      ),
                    ),
                    Icon(
                      Icons.cancel,
                      size: 16,
                      color: theme.iconColorScheme.tertiary,
                    ),
                  ],
                ),
              );
            }),
            TextField(
              enabled: !isDisabled,
              decoration: InputDecoration(
                hintText: items.isEmpty ? emptyLabel ?? "(optional)" : null,
                hintStyle: theme.textStyle.body.standard(
                  color: theme.textColorScheme.tertiary,
                ),
                border: InputBorder.none,
                constraints: const BoxConstraints(maxWidth: 120),
                isCollapsed: true,
                isDense: true,
              ),
              style: theme.textStyle.body.standard(
                color: isDisabled
                    ? theme.textColorScheme.tertiary
                    : theme.textColorScheme.primary,
              ),
            ),
          ],
        ),
      );
    }

    return Text(
      items.isEmpty ? emptyLabel ?? "(optional)" : items.first.label,
      style: theme.textStyle.body.standard(
        color: isDisabled || items.isEmpty
            ? theme.textColorScheme.tertiary
            : theme.textColorScheme.primary,
      ),
      overflow: TextOverflow.ellipsis,
      maxLines: 1,
    );
  }
}

class _DropdownPopoverContents<T extends AFDropDownMenuMixin>
    extends StatefulWidget {
  const _DropdownPopoverContents({
    required this.items,
    this.selectedItems = const [],
    this.onSelected,
    required this.onDismiss,
    this.isMultiselect = false,
    this.selectedIcon,
  });

  final List<T> items;
  final List<T> selectedItems;
  final void Function(T? value)? onSelected;
  final VoidCallback onDismiss;
  final bool isMultiselect;
  final Widget? selectedIcon;

  @override
  State<_DropdownPopoverContents<T>> createState() =>
      _DropdownPopoverContentsState<T>();
}

class _DropdownPopoverContentsState<T extends AFDropDownMenuMixin>
    extends State<_DropdownPopoverContents<T>> {
  final _focus = FocusNode(debugLabel: 'AFDropdown options');
  final _scroll = ScrollController(keepScrollOffset: false);
  int _activeIndex = -1;
  double _rowExtent = 0;
  double _listPadding = 0;

  @override
  void initState() {
    super.initState();
    _activeIndex = _initialIndex();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _focus.requestFocus();
      _revealActive();
    });
  }

  int _initialIndex() {
    if (widget.items.isEmpty) return -1;
    final selected = widget.items.indexWhere(widget.selectedItems.contains);
    return selected < 0 ? 0 : selected;
  }

  @override
  void didUpdateWidget(covariant _DropdownPopoverContents<T> oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!identical(oldWidget.items, widget.items)) {
      final previous = _activeIndex >= 0 &&
              _activeIndex < oldWidget.items.length
          ? oldWidget.items[_activeIndex]
          : null;
      final index = widget.items.indexWhere((item) => item == previous);
      _activeIndex = index < 0 ? _initialIndex() : index;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _revealActive();
      });
    }
  }

  @override
  void dispose() {
    _focus.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _revealActive() {
    if (_activeIndex < 0 || !_scroll.hasClients || _rowExtent <= 0) return;
    final position = _scroll.position;
    if (!position.hasContentDimensions) return;
    final top = _listPadding + _activeIndex * _rowExtent;
    final bottom = top + _rowExtent;
    var target = position.pixels;
    if (_activeIndex == 0) {
      target = position.minScrollExtent;
    } else if (_activeIndex == widget.items.length - 1) {
      target = position.maxScrollExtent;
    } else if (top < target) {
      target = top;
    } else if (bottom > target + position.viewportDimension) {
      target = bottom - position.viewportDimension;
    }
    target = target.clamp(position.minScrollExtent, position.maxScrollExtent)
        .toDouble();
    if (target != position.pixels) _scroll.jumpTo(target);
  }

  void _moveTo(int index) {
    if (widget.items.isEmpty) return;
    final next = index.clamp(0, widget.items.length - 1).toInt();
    setState(() => _activeIndex = next);
    // Wait for the new layout so a virtualized list has its current extent.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _revealActive();
    });
  }

  KeyEventResult _handleKey(FocusNode node, KeyEvent event) {
    if (event is! KeyDownEvent && event is! KeyRepeatEvent) {
      return KeyEventResult.ignored;
    }
    final key = event.logicalKey;
    if (key == LogicalKeyboardKey.escape) {
      if (event is KeyDownEvent) widget.onDismiss();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.arrowDown) {
      _moveTo(_activeIndex + 1);
    } else if (key == LogicalKeyboardKey.arrowUp) {
      _moveTo(_activeIndex - 1);
    } else if (key == LogicalKeyboardKey.home) {
      _moveTo(0);
    } else if (key == LogicalKeyboardKey.end) {
      _moveTo(widget.items.length - 1);
    } else if (key == LogicalKeyboardKey.enter ||
        key == LogicalKeyboardKey.space) {
      if (event is KeyDownEvent &&
          _activeIndex >= 0 &&
          _activeIndex < widget.items.length) {
        widget.onSelected?.call(widget.items[_activeIndex]);
      }
    } else {
      return KeyEventResult.ignored;
    }
    return KeyEventResult.handled;
  }

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    final style = theme.textStyle.body.standard(
      color: theme.textColorScheme.primary,
    );
    final painter = TextPainter(
      text: TextSpan(text: 'Mgآ', style: style),
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
      maxLines: 1,
    )..layout();
    final platform = Theme.of(context).platform;
    final mobile = platform == TargetPlatform.android ||
        platform == TargetPlatform.iOS;
    // Keep a predictable extent for virtualized keyboard scrolling, but
    // measure the scaled text rather than clipping it to a fixed row height.
    final contentHeight = painter.height > 20 ? painter.height : 20.0;
    painter.dispose();
    final measured = contentHeight + theme.spacing.xs * 2 + 4;
    final minimum = mobile ? 44.0 : 30.0;
    final extent = measured > minimum ? measured : minimum;
    if (_rowExtent != extent || _listPadding != theme.spacing.xs) {
      _rowExtent = extent;
      _listPadding = theme.spacing.xs;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _focus.hasFocus) _revealActive();
      });
    }

    return Focus(
      focusNode: _focus,
      autofocus: true,
      // One focus owner handles the active index. The scrollable and its
      // virtualized rows must not independently handle Home/End or Arrow keys.
      descendantsAreFocusable: false,
      descendantsAreTraversable: false,
      onKeyEvent: _handleKey,
      onFocusChange: (_) {
        if (mounted) setState(() {});
      },
      child: LayoutBuilder(
        builder: (context, constraints) {
          final contentHeight =
              widget.items.length * _rowExtent + 2 * _listPadding;
          final height = constraints.constrainHeight(contentHeight);
          return SizedBox(
            height: height,
            child: ListView.builder(
              primary: false,
              controller: _scroll,
              itemCount: widget.items.length,
              itemExtent: _rowExtent,
              physics: const ClampingScrollPhysics(),
              padding: EdgeInsets.all(_listPadding),
              itemBuilder: (context, index) =>
                  _buildItem(context, index, style),
            ),
          );
        },
      ),
    );
  }

  Widget _buildItem(BuildContext context, int index, TextStyle style) {
    final theme = AppFlowyTheme.of(context);
    final item = widget.items[index];
    final selected = widget.selectedItems.contains(item);
    final active = _focus.hasFocus && _activeIndex == index;

    return Semantics(
      selected: selected,
      child: AFBaseButton(
        padding: EdgeInsets.symmetric(
          vertical: theme.spacing.xs,
          horizontal: theme.spacing.m,
        ),
        borderRadius: theme.borderRadius.xs,
        borderColor: (_, __, ___, focused) =>
            active || focused
                ? theme.borderColorScheme.themeThick
                : Colors.transparent,
        builder: (context, _, __) => Row(
          spacing: theme.spacing.m,
          children: [
            Expanded(
              child: Text(
                item.label,
                style: style,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
            if (selected)
              widget.selectedIcon ??
                  Icon(
                    Icons.check,
                    color: theme.fillColorScheme.themeThick,
                    size: 20,
                  ),
          ],
        ),
        backgroundColor: (_, hovering, __) {
          if (selected && !widget.isMultiselect) {
            return theme.fillColorScheme.themeSelect;
          }
          if (active || hovering) return theme.fillColorScheme.contentHover;
          return Colors.transparent;
        },
        onTap: widget.onSelected == null ? null : () {
          setState(() => _activeIndex = index);
          widget.onSelected?.call(item);
        },
      ),
    );
  }
}
