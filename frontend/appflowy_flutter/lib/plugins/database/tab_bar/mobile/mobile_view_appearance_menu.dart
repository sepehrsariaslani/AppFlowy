import 'package:flutter/material.dart';

import 'mobile_view_appearance.dart';

class MobileViewAppearanceMenu extends StatelessWidget {
  const MobileViewAppearanceMenu({
    super.key,
    required this.mode,
    required this.title,
    required this.hint,
    required this.labels,
    required this.onSelected,
  });

  final MobileViewAppearance mode;
  final String title;
  final String hint;
  final Map<MobileViewAppearance, String> labels;
  final ValueChanged<MobileViewAppearance> onSelected;

  @override
  Widget build(BuildContext context) {
    return PopupMenuButton<MobileViewAppearance>(
      key: const ValueKey('mobile-database-view-appearance-menu'),
      tooltip: title,
      initialValue: mode,
      onSelected: onSelected,
      itemBuilder: (_) => [
        for (final option in MobileViewAppearance.values)
          CheckedPopupMenuItem(
            value: option,
            checked: mode == option,
            child: Text(labels[option] ?? option.name),
          ),
      ],
      child: ListTile(
        title: Text(title),
        subtitle: Text(hint),
        trailing: const Icon(Icons.expand_more),
      ),
    );
  }
}
