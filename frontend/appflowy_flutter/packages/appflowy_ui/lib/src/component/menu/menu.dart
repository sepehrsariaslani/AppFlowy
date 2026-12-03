import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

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
    this.keyboardNavigation = false,
  });

  /// The list of widgets to display in the menu (sections or menu items).
  final List<Widget> children;

  /// The width of the menu.
  final double? width;

  final Color? backgroundColor;

  /// Optional height cap; the default keeps long menus within the viewport.
  final double? maxHeight;

  /// Opt in for action-only menus; mixed editors and custom context menus
  /// retain their own focus and keyboard handling.
  final bool keyboardNavigation;

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    final viewport = MediaQuery.sizeOf(context).height;
    final defaultHeight = (viewport * .65).clamp(0.0, 480.0).toDouble();
    final menu = LayoutBuilder(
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
    return keyboardNavigation ? _MenuKeyboardScope(child: menu) : menu;
  }
}

class _MenuKeyboardScope extends StatefulWidget {
  const _MenuKeyboardScope({required this.child});
  final Widget child;

  @override
  State<_MenuKeyboardScope> createState() => _MenuKeyboardScopeState();
}

class _MenuKeyboardScopeState extends State<_MenuKeyboardScope> {
  final _scope = FocusScopeNode(debugLabel: 'AFMenu actions');

  @override
  void dispose() {
    _scope.dispose();
    super.dispose();
  }

  KeyEventResult _handleKey(FocusNode node, KeyEvent event) {
    if (event is! KeyDownEvent && event is! KeyRepeatEvent) {
      return KeyEventResult.ignored;
    }
    final current = FocusManager.instance.primaryFocus;
    if (current != _scope && current is! AFMenuItemFocusNode) {
      return KeyEventResult.ignored;
    }
    final key = event.logicalKey;
    if (key != LogicalKeyboardKey.arrowDown &&
        key != LogicalKeyboardKey.arrowUp &&
        key != LogicalKeyboardKey.home &&
        key != LogicalKeyboardKey.end) {
      return KeyEventResult.ignored;
    }
    final actions = _scope.descendants.whereType<AFMenuItemFocusNode>()
        .where((item) => item.canRequestFocus && !item.skipTraversal).toList();
    if (actions.isEmpty) return KeyEventResult.ignored;
    final index = actions.indexOf(current is AFMenuItemFocusNode ? current : _scope);
    final next = key == LogicalKeyboardKey.home ? 0
        : key == LogicalKeyboardKey.end ? actions.length - 1
        : key == LogicalKeyboardKey.arrowDown ? (index + 1) % actions.length
        : index <= 0 ? actions.length - 1 : index - 1;
    final target = actions[next];
    target.requestFocus();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final context = target.context;
      if (mounted && target.hasPrimaryFocus && context != null && context.mounted) {
        Scrollable.ensureVisible(context, duration: Duration.zero,
            alignmentPolicy: key == LogicalKeyboardKey.arrowUp ||
                    key == LogicalKeyboardKey.home
                ? ScrollPositionAlignmentPolicy.keepVisibleAtStart
                : ScrollPositionAlignmentPolicy.keepVisibleAtEnd);
      }
    });
    return KeyEventResult.handled;
  }

  @override
  Widget build(BuildContext context) => FocusScope(
        node: _scope,
        autofocus: true,
        onKeyEvent: _handleKey,
        child: widget.child,
      );
}
