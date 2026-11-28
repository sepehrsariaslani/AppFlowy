import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flutter/material.dart';

export 'menu_item.dart';
export 'section.dart';
export 'text_menu_item.dart';

/// The main menu container widget, supporting sections, menu items.
class AFMenu extends StatelessWidget {
  const AFMenu({
    super.key,
    required this.children,
    this.width,
    this.backgroundColor,
    this.maxHeight,
  });

  /// The list of widgets to display in the menu (sections or menu items).
  final List<Widget> children;

  /// The width of the menu.
  final double? width;

  final Color? backgroundColor;

  /// Optional height cap; the default keeps long menus within the viewport.
  final double? maxHeight;

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    final viewport = MediaQuery.sizeOf(context).height;
    final defaultHeight = (viewport * .65).clamp(0.0, 480.0).toDouble();
    return LayoutBuilder(
      builder: (context, constraints) => Container(
        decoration: BoxDecoration(
          color: backgroundColor ?? theme.surfaceColorScheme.primary,
          borderRadius: BorderRadius.circular(theme.borderRadius.s),
          border: Border.all(color: theme.borderColorScheme.primary),
          boxShadow: theme.shadow.small,
        ),
        width: width ?? (constraints.hasBoundedWidth ? null : 240),
        constraints: BoxConstraints(maxHeight: maxHeight ?? defaultHeight),
        padding: EdgeInsets.all(theme.spacing.xs),
        child: SingleChildScrollView(
          primary: false,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: children,
          ),
        ),
      ),
    );
  }
}
