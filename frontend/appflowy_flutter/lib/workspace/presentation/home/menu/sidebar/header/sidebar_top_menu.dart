import 'dart:io' show Platform;

import 'package:appflowy/core/frameless_window.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/workspace/application/home/home_setting_bloc.dart';
import 'package:appflowy/workspace/application/menu/sidebar_sections_bloc.dart';
import 'package:appflowy/workspace/presentation/home/home_sizes.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra_ui/widget/flowy_tooltip.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:universal_platform/universal_platform.dart';

/// Sidebar top menu is the top bar of the sidebar.
///
/// in the top menu, we have:
///   - appflowy icon (Windows or Linux)
///   - close / expand sidebar button
class SidebarTopMenu extends StatelessWidget {
  const SidebarTopMenu({
    super.key,
    required this.isSidebarOnHover,
  });

  final ValueNotifier<bool> isSidebarOnHover;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<SidebarSectionsBloc, SidebarSectionsState>(
      builder: (context, _) => SizedBox(
        height: !UniversalPlatform.isWindows ? HomeSizes.topBarHeight : 45,
        child: MoveWindowDetector(
          child: Row(
            children: [
              _buildLogoIcon(context),
              const Spacer(),
              _buildCollapseMenuButton(context),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildLogoIcon(BuildContext context) {
    if (Platform.isMacOS) {
      return const SizedBox.shrink();
    }

    return Padding(
      padding: const EdgeInsetsDirectional.only(top: 12, start: 8),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const FlowySvg(
            FlowySvgs.app_logo_xl,
            size: Size.square(22),
            blendMode: null,
          ),
          const SizedBox(width: 6),
          Text(
            LocaleKeys.appName.tr(),
            style: Theme.of(context).textTheme.titleSmall,
          ),
        ],
      ),
    );
  }

  Widget _buildCollapseMenuButton(BuildContext context) {
    final settingState = context.read<HomeSettingBloc?>()?.state;
    final isNotificationPanelCollapsed =
        settingState?.isNotificationPanelCollapsed ?? true;

    final textSpan = TextSpan(
      children: [
        TextSpan(
          text: LocaleKeys.sideBar_closeSidebar.tr(),
          style: context.tooltipTextStyle(),
        ),
        if (isNotificationPanelCollapsed)
          TextSpan(
            text: '\n${Platform.isMacOS ? '⌘+.' : 'Ctrl+\\'}',
            style: context
                .tooltipTextStyle()
                ?.copyWith(color: Theme.of(context).hintColor),
          ),
      ],
    );
    final theme = AppFlowyTheme.of(context);

    return Padding(
      padding: const EdgeInsetsDirectional.only(top: 8, end: 4),
      child: FlowyTooltip(
        richMessage: textSpan,
        child: IconButton(
          onPressed: () => context.read<HomeSettingBloc>().collapseMenu(),
          constraints: const BoxConstraints.tightFor(width: 28, height: 28),
          padding: EdgeInsets.zero,
          iconSize: 18,
          color: theme.iconColorScheme.secondary,
          icon: Icon(Directionality.of(context) == TextDirection.rtl
              ? Icons.keyboard_double_arrow_right
              : Icons.keyboard_double_arrow_left,),
        ),
      ),
    );
  }
}
