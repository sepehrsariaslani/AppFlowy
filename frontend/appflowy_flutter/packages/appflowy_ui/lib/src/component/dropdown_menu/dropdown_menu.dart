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

  @override
  void dispose() {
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
                      controller.hide();
                    }
                    widget.onSelected?.call(item);
                  },
                  selectedItems: widget.selectedItems,
                  selectedIcon: widget.selectedIcon,
                  isMultiselect: widget.isMultiselect,
                ),
              );
            },
            child: AFBaseButton(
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
    extends StatelessWidget {
  const _DropdownPopoverContents({
    super.key,
    required this.items,
    this.selectedItems = const [],
    this.onSelected,
    this.isMultiselect = false,
    this.selectedIcon,
  });

  final List<T> items;
  final List<T> selectedItems;
  final void Function(T? value)? onSelected;
  final bool isMultiselect;
  final Widget? selectedIcon;

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);

    return FocusScope(
      autofocus: true,
      onKeyEvent: (node, event) {
        if (event is! KeyDownEvent && event is! KeyRepeatEvent) {
          return KeyEventResult.ignored;
        }
        final focused = FocusManager.instance.primaryFocus;
        if (focused == null) return KeyEventResult.ignored;
        if (event.logicalKey == LogicalKeyboardKey.arrowDown) {
          focused.nextFocus();
          return KeyEventResult.handled;
        }
        if (event.logicalKey == LogicalKeyboardKey.arrowUp) {
          focused.previousFocus();
          return KeyEventResult.handled;
        }
        return KeyEventResult.ignored;
      },
      child: ListView.builder(
        itemCount: items.length,
        physics: const ClampingScrollPhysics(),
        padding: EdgeInsets.all(theme.spacing.xs),
        shrinkWrap: true,
        itemBuilder: itemBuilder,
      ),
    );
  }

  Widget itemBuilder(BuildContext context, int index) {
    final theme = AppFlowyTheme.of(context);
    final item = items[index];

    return Semantics(
      selected: selectedItems.contains(item),
      child: AFBaseButton(
        autofocus: index == 0,
        padding: EdgeInsets.symmetric(
          vertical: theme.spacing.xs,
          horizontal: theme.spacing.m,
        ),
        borderRadius: theme.borderRadius.xs,
        borderColor: (context, isHovering, disabled, isFocused) {
          return Colors.transparent;
        },
        builder: (context, _, __) {
          return Row(
            spacing: theme.spacing.m,
            children: [
              Expanded(
                child: Text(
                  item.label,
                  style: theme.textStyle.body
                      .standard(color: theme.textColorScheme.primary)
                      .copyWith(overflow: TextOverflow.ellipsis),
                ),
              ),
              if (selectedItems.contains(item))
                selectedIcon ??
                    Icon(
                      Icons.check,
                      color: theme.fillColorScheme.themeThick,
                      size: 20.0,
                    ),
            ],
          );
        },
        backgroundColor: (context, isHovering, _) {
          if (selectedItems.contains(item) && !isMultiselect) {
            return theme.fillColorScheme.themeSelect;
          }
          if (isHovering) {
            return theme.fillColorScheme.contentHover;
          }
          return Colors.transparent;
        },
        onTap: () {
          onSelected?.call(item);
        },
      ),
    );
  }
}
