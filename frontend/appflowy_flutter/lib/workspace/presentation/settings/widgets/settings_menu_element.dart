import 'package:appflowy/workspace/application/settings/settings_dialog_bloc.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flowy_infra_ui/widget/spacing.dart';
import 'package:flutter/material.dart';

class SettingsMenuElement extends StatelessWidget {
  const SettingsMenuElement({
    super.key,
    required this.page,
    required this.label,
    required this.icon,
    required this.changeSelectedPage,
    required this.selectedPage,
  });

  final SettingsPage page;
  final SettingsPage selectedPage;
  final String label;
  final Widget icon;
  final Function changeSelectedPage;

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    return AFBaseButton(
      onTap: () => changeSelectedPage(page),
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
      borderRadius: 4,
      borderColor: (_, __, ___, ____) => Colors.transparent,
      backgroundColor: (_, isHovering, __) {
        if (isHovering) {
          return theme.fillColorScheme.contentHover;
        } else if (page == selectedPage) {
          return theme.fillColorScheme.contentHover;
        }
        return Colors.transparent;
      },
      builder: (_, __, ___) {
        return Row(
          children: [
            SizedBox.square(dimension: 18, child: FittedBox(child: icon)),
            const HSpace(8),
            Expanded(child: Text(
              label,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: theme.textStyle.body.standard(
                color: page == selectedPage ? theme.textColorScheme.primary :
                  theme.textColorScheme.secondary,
              ).copyWith(fontSize: 13, fontWeight: page == selectedPage
                ? FontWeight.w600 : FontWeight.w400,),
            ),),
          ],
        );
      },
    );
  }

  // return FlowyHover(
  //   isSelected: () => page == selectedPage,
  //   resetHoverOnRebuild: false,
  //   style: HoverStyle(
  //     hoverColor: AFThemeExtension.of(context).greyHover,
  //     borderRadius: BorderRadius.circular(4),
  //   ),
  //   builder: (_, isHovering) => ListTile(
  //     dense: true,
  //     leading: iconWidget(
  //       isHovering || page == selectedPage
  //           ? Theme.of(context).colorScheme.onSurface
  //           : AFThemeExtension.of(context).textColor,
  //     ),
  //     onTap: () => changeSelectedPage(page),
  //     selected: page == selectedPage,
  //     selectedColor: Theme.of(context).colorScheme.onSurface,
  //     selectedTileColor: Theme.of(context).colorScheme.primary,
  //     shape: RoundedRectangleBorder(
  //       borderRadius: BorderRadius.circular(5),
  //     ),
  //     minLeadingWidth: 0,
  //     title: FlowyText.medium(
  //       label,
  //       fontSize: FontSizes.s14,
  //       overflow: TextOverflow.ellipsis,
  //       color: page == selectedPage
  //           ? Theme.of(context).colorScheme.onSurface
  //           : null,
  //     ),
  //   ),
  // );
}
