import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/material.dart';

import 'mobile_selection_menu_item.dart';

class MobileSelectionMenuItemWidget extends StatelessWidget {
  const MobileSelectionMenuItemWidget({
    super.key,
    required this.editorState,
    required this.menuService,
    required this.item,
    required this.isSelected,
    required this.selectionMenuStyle,
    required this.onTap,
  });

  final EditorState editorState;
  final SelectionMenuService menuService;
  final SelectionMenuItem item;
  final bool isSelected;
  final MobileSelectionMenuStyle selectionMenuStyle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final style = selectionMenuStyle;
    final showSubmenu = item is MobileSelectionMenuItem &&
        (item as MobileSelectionMenuItem).isNotEmpty;
    return Container(
      width: 240,
      padding: const EdgeInsets.symmetric(horizontal: 6),
      child: Semantics(
        selected: isSelected,
        child: TextButton.icon(
        icon: item.icon(
          editorState,
          isSelected,
          selectionMenuStyle,
        ),
        style: ButtonStyle(
          alignment: AlignmentDirectional.centerStart,
          minimumSize: const WidgetStatePropertyAll(Size(0, 44)),
          shape: const WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: BorderRadius.all(Radius.circular(6)))),
          overlayColor: WidgetStateProperty.all(Theme.of(context).colorScheme.onSurface.withValues(alpha: .08)),
          backgroundColor: isSelected
              ? WidgetStateProperty.all(
                  style.selectionMenuItemSelectedColor,
                )
              : WidgetStateProperty.all(Colors.transparent),
        ),
        label: Row(
          children: [
            Expanded(
              child: item.nameBuilder?.call(item.name, style, isSelected) ??
                Text(
                  item.name,
                  textAlign: TextAlign.start,
                  style: TextStyle(
                    color: style.selectionMenuItemTextColor,
                    fontSize: 14.0,
                  ),
                  overflow: TextOverflow.ellipsis,
                ),),
            if (showSubmenu) ...[
              const SizedBox(width: 8),
              Icon(
                Directionality.of(context) == TextDirection.rtl
                    ? Icons.keyboard_arrow_left_rounded
                    : Icons.keyboard_arrow_right_rounded,
                size: 18,
                color: style.selectionMenuItemRightIconColor,
              ),
            ],
          ],
        ),
        onPressed: () {
          onTap.call();
          item.handler(
            editorState,
            menuService,
            context,
          );
        },
        ),
      ),
    );
  }
}

class MobileSelectionMenuStyle extends SelectionMenuStyle {
  const MobileSelectionMenuStyle({
    required super.selectionMenuBackgroundColor,
    required super.selectionMenuItemTextColor,
    required super.selectionMenuItemIconColor,
    required super.selectionMenuItemSelectedTextColor,
    required super.selectionMenuItemSelectedIconColor,
    required super.selectionMenuItemSelectedColor,
    required super.selectionMenuUnselectedLabelColor,
    required super.selectionMenuDividerColor,
    required super.selectionMenuLinkBorderColor,
    required super.selectionMenuInvalidLinkColor,
    required super.selectionMenuButtonColor,
    required super.selectionMenuButtonTextColor,
    required super.selectionMenuButtonIconColor,
    required super.selectionMenuButtonBorderColor,
    required super.selectionMenuTabIndicatorColor,
    required this.selectionMenuItemRightIconColor,
  });

  final Color selectionMenuItemRightIconColor;

  factory MobileSelectionMenuStyle.fromTheme(ThemeData theme) {
    final c = theme.colorScheme;
    return MobileSelectionMenuStyle(
      selectionMenuBackgroundColor: c.surface,
      selectionMenuItemTextColor: c.onSurface,
      selectionMenuItemIconColor: c.onSurfaceVariant,
      selectionMenuItemSelectedColor: theme.hoverColor,
      selectionMenuItemRightIconColor: c.onSurfaceVariant,
      selectionMenuItemSelectedTextColor: c.onSurface,
      selectionMenuItemSelectedIconColor: c.onSurface,
      selectionMenuUnselectedLabelColor: c.onSurfaceVariant,
      selectionMenuDividerColor: c.outlineVariant,
      selectionMenuLinkBorderColor: c.outline,
      selectionMenuInvalidLinkColor: c.error,
      selectionMenuButtonColor: c.primary,
      selectionMenuButtonTextColor: c.onPrimary,
      selectionMenuButtonIconColor: c.onPrimary,
      selectionMenuButtonBorderColor: c.primary,
      selectionMenuTabIndicatorColor: c.primary,
    );
  }

  static const MobileSelectionMenuStyle light = MobileSelectionMenuStyle(
    selectionMenuBackgroundColor: Color(0xFFFFFFFF),
    selectionMenuItemTextColor: Color(0xFF37352F),
    selectionMenuItemIconColor: Color(0xFF37352F),
    selectionMenuItemSelectedColor: Color(0xFFF7F7F5),
    selectionMenuItemRightIconColor: Color(0xFF706D68),
    selectionMenuItemSelectedTextColor: Color(0xFF1B6DC2),
    selectionMenuItemSelectedIconColor: Color(0xFF1B6DC2),
    selectionMenuUnselectedLabelColor: Color(0xFF37352F),
    selectionMenuDividerColor: Color(0xFFE3E1DE),
    selectionMenuLinkBorderColor: Color(0xFFE3E1DE),
    selectionMenuInvalidLinkColor: Color(0xFFB4453D),
    selectionMenuButtonColor: Color(0xFF1B6DC2),
    selectionMenuButtonTextColor: Color(0xFF37352F),
    selectionMenuButtonIconColor: Color(0xFF37352F),
    selectionMenuButtonBorderColor: Color(0xFF1B6DC2),
    selectionMenuTabIndicatorColor: Color(0xFF1B6DC2),
  );

  static const MobileSelectionMenuStyle dark = MobileSelectionMenuStyle(
    selectionMenuBackgroundColor: Color(0xFF191919),
    selectionMenuItemTextColor: Color(0xFFE6E5E2),
    selectionMenuItemIconColor: Color(0xFFE6E5E2),
    selectionMenuItemSelectedColor: Color(0xFF303030),
    selectionMenuItemRightIconColor: Color(0xFFADA9A3),
    selectionMenuItemSelectedTextColor: Color(0xFF65AAF0),
    selectionMenuItemSelectedIconColor: Color(0xFF65AAF0),
    selectionMenuUnselectedLabelColor: Color(0xFFADA9A3),
    selectionMenuDividerColor: Color(0xFF373737),
    selectionMenuLinkBorderColor: Color(0xFF373737),
    selectionMenuInvalidLinkColor: Color(0xFFEE8B85),
    selectionMenuButtonColor: Color(0xFF65AAF0),
    selectionMenuButtonTextColor: Color(0xFFE6E5E2),
    selectionMenuButtonIconColor: Color(0xFFE6E5E2),
    selectionMenuButtonBorderColor: Color(0xFF65AAF0),
    selectionMenuTabIndicatorColor: Color(0xFF65AAF0),
  );
}
