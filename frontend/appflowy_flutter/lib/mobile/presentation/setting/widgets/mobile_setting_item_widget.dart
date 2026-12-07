import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';

class MobileSettingItem extends StatelessWidget {
  const MobileSettingItem({
    super.key,
    this.name,
    this.padding = const EdgeInsets.only(bottom: 4),
    this.trailing,
    this.leadingIcon,
    this.title,
    this.subtitle,
    this.onTap,
  });

  final String? name;
  final EdgeInsets padding;
  final Widget? trailing;
  final Widget? leadingIcon;
  final Widget? subtitle;
  final VoidCallback? onTap;
  final Widget? title;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: padding,
      child: LayoutBuilder(builder: (context, constraints) => ListTile(
        title: title ?? _buildDefaultTitle(context, name),
        subtitle: subtitle,
        trailing: trailing == null ? null : ConstrainedBox(
          constraints: BoxConstraints(maxWidth: constraints.hasBoundedWidth ? constraints.maxWidth * .45 : 160),
          child: trailing!,
        ),
        onTap: onTap,
        // Settings are navigation controls; keep a reliable mobile touch
        // target even when the rest of the settings layout is compact.
        minTileHeight: 48,
        contentPadding: EdgeInsets.zero,
      ),),
    );
  }

  Widget _buildDefaultTitle(BuildContext context, String? name) {
    final theme = AppFlowyTheme.of(context);
    return Row(
      children: [
        if (leadingIcon != null) ...[
          leadingIcon!,
          const HSpace(8),
        ],
        Expanded(
          child: Text(
            name ?? '',
            style: theme.textStyle.heading4.standard(
              color: theme.textColorScheme.primary,
            ),
            maxLines: 3,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }
}
