import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/mobile/presentation/notifications/mobile_notifications_screen.dart';
import 'package:appflowy/mobile/presentation/widgets/navigation_bar_button.dart';
import 'package:appflowy/shared/popup_menu/appflowy_popup_menu.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/user/application/reminder/reminder_bloc.dart';
import 'package:appflowy/workspace/presentation/notifications/number_red_dot.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';

import 'home/mobile_home_page.dart';
import 'favorite/mobile_favorite_page.dart';
import 'search/mobile_search_page.dart';

enum BottomNavigationBarActionType {
  home,
  notificationMultiSelect,
}

final PropertyValueNotifier<ViewLayoutPB?> mobileCreateNewPageNotifier =
    PropertyValueNotifier(null);
final ValueNotifier<BottomNavigationBarActionType> bottomNavigationBarType =
    ValueNotifier(BottomNavigationBarActionType.home);
final ValueNotifier<String?> bottomNavigationBarItemType =
    ValueNotifier(BottomNavigationBarItemType.home.label);

enum BottomNavigationBarItemType {
  home,
  search,
  add,
  notification,
  favorites;

  String get label => name;
  String? get routeName {
    return switch (this) {
      home => MobileHomeScreen.routeName,
      search => MobileSearchScreen.routeName,
      notification => MobileNotificationsScreenV2.routeName,
      add => null,
      favorites => MobileFavoriteScreen.routeName,
    };
  }

  ValueKey get valueKey {
    return ValueKey(label);
  }

  Widget get iconWidget {
    return switch (this) {
      home => const FlowySvg(FlowySvgs.m_home_unselected_m),
      search => const FlowySvg(FlowySvgs.m_home_search_icon_m),
      add => const FlowySvg(FlowySvgs.m_home_add_m),
      notification => const _NotificationNavigationBarItemIcon(),
      favorites => const Icon(Icons.star_border_rounded, size: 24),
    };
  }

  Widget? get activeIcon {
    return switch (this) {
      home => const FlowySvg(FlowySvgs.m_home_selected_m, blendMode: null),
      search =>
        const FlowySvg(FlowySvgs.m_home_search_icon_active_m, blendMode: null),
      add => null,
      notification => const _NotificationNavigationBarItemIcon(isActive: true),
      favorites => const Icon(Icons.star_rounded, size: 24),
    };
  }

  String get localizedLabel => switch (this) {
    home => 'notionUi.mobileHome'.tr(),
    search => LocaleKeys.search_label.tr(),
    add => 'notionUi.newPage'.tr(),
    notification => 'notionUi.mobileInbox'.tr(),
    favorites => 'notionUi.mobileFavorites'.tr(),
  };

  // Router branch order is independent of visual buttons.
  int? get branchIndex => switch (this) {
    home => 0, search => 1, favorites => 2, notification => 3, add => null,
  };
  static const destinations = [home, search, favorites, notification, add];

  BottomNavigationBarItem get navigationItem {
    return BottomNavigationBarItem(
      key: valueKey,
      label: localizedLabel,
      icon: iconWidget,
      activeIcon: activeIcon,
    );
  }
}


/// Builds the "shell" for the app by building a Scaffold with a
/// BottomNavigationBar, where [child] is placed in the body of the Scaffold.
class MobileBottomNavigationBar extends StatefulWidget {
  /// Constructs an [MobileBottomNavigationBar].
  const MobileBottomNavigationBar({
    required this.navigationShell,
    super.key,
  });

  /// The navigation shell and container for the branch Navigators.
  final StatefulNavigationShell navigationShell;

  @override
  State<MobileBottomNavigationBar> createState() =>
      _MobileBottomNavigationBarState();
}

class _MobileBottomNavigationBarState extends State<MobileBottomNavigationBar> {
  Widget? _bottomNavigationBar;

  @override
  void initState() {
    super.initState();

    bottomNavigationBarType.addListener(_animate);
  }

  @override
  void dispose() {
    bottomNavigationBarType.removeListener(_animate);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    _bottomNavigationBar = switch (bottomNavigationBarType.value) {
      BottomNavigationBarActionType.home =>
        _buildHomePageNavigationBar(context),
      BottomNavigationBarActionType.notificationMultiSelect =>
        _buildNotificationNavigationBar(context),
    };

    return Scaffold(
      body: widget.navigationShell,
      extendBody: false,
      bottomNavigationBar: AnimatedSwitcher(
        duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 160),
        switchInCurve: Curves.easeInOut,
        switchOutCurve: Curves.easeInOut,
        transitionBuilder: _transitionBuilder,
        child: _bottomNavigationBar,
      ),
    );
  }

  Widget _buildHomePageNavigationBar(BuildContext context) {
    return _HomePageNavigationBar(
      navigationShell: widget.navigationShell,
    );
  }

  Widget _buildNotificationNavigationBar(BuildContext context) {
    return const _NotificationNavigationBar();
  }

  // widget A going down, widget B going up
  Widget _transitionBuilder(
    Widget child,
    Animation<double> animation,
  ) {
    return SlideTransition(
      position: Tween<Offset>(
        begin: const Offset(0, 1),
        end: Offset.zero,
      ).animate(animation),
      child: child,
    );
  }

  void _animate() {
    if (mounted) setState(() {});
  }
}

class _NotificationNavigationBarItemIcon extends StatelessWidget {
  const _NotificationNavigationBarItemIcon({
    this.isActive = false,
  });

  final bool isActive;

  @override
  Widget build(BuildContext context) {
    return BlocProvider.value(
      value: getIt<ReminderBloc>(),
      child: BlocBuilder<ReminderBloc, ReminderState>(
        builder: (context, state) {
          final hasUnreads = state.reminders.any(
            (reminder) => !reminder.isRead,
          );
          return SizedBox(
            width: 28,
            height: 28,
            child: Stack(
              children: [
                Center(
                  child: isActive
                      ? const FlowySvg(
                          FlowySvgs.m_home_active_notification_m,
                          blendMode: null,
                        )
                      : const FlowySvg(
                          FlowySvgs.m_home_notification_m,
                        ),
                ),
                if (hasUnreads)
                  const Align(
                    alignment: AlignmentDirectional.topEnd,
                    child: NumberedRedDot.mobile(),
                  ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _HomePageNavigationBar extends StatelessWidget {
  const _HomePageNavigationBar({
    required this.navigationShell,
  });

  final StatefulNavigationShell navigationShell;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: colors.surface,
        border: Border(top: BorderSide(color: colors.outlineVariant)),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(4, 4, 4, 4),
          child: Row(children: [
            for (final item in BottomNavigationBarItemType.destinations)
              Expanded(child: _destination(context, item)),
          ],),
        ),
      ),
    );
  }

  Widget _destination(BuildContext context, BottomNavigationBarItemType item) {
    final colors = Theme.of(context).colorScheme;
    final selected = item.branchIndex == navigationShell.currentIndex;
    final isAdd = item == BottomNavigationBarItemType.add;
    final color = selected || isAdd ? colors.onSurface : colors.onSurfaceVariant;
    final icon = switch (item) {
      BottomNavigationBarItemType.home => Icon(selected ? Icons.home_filled : Icons.home_outlined, size: 23),
      BottomNavigationBarItemType.search => const Icon(Icons.search_rounded, size: 24),
      BottomNavigationBarItemType.favorites => Icon(selected ? Icons.star_rounded : Icons.star_border_rounded, size: 23),
      BottomNavigationBarItemType.notification => _NotificationNavigationBarItemIcon(isActive: selected),
      BottomNavigationBarItemType.add => const Icon(Icons.add, size: 24),
    };
    return Semantics(
      button: true, selected: selected, label: item.localizedLabel,
      child: Tooltip(
        message: item.localizedLabel,
        child: InkWell(
          key: item.valueKey,
          onTap: () => _onTap(context, item),
          borderRadius: BorderRadius.circular(8),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 52),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 2),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Container(
                  width: 40, height: 28,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: selected || isAdd ? colors.surfaceContainerHighest : Colors.transparent,
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: IconTheme(data: IconThemeData(color: color), child: icon),
                ),
                const SizedBox(height: 3),
                Text(item.localizedLabel,
                  maxLines: 2, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 11, height: 1.15, color: color,
                    fontWeight: selected ? FontWeight.w600 : FontWeight.w400,),),
              ],),
            ),
          ),
        ),
      ),
    );
  }

  void _onTap(BuildContext context, BottomNavigationBarItemType item) {
    closePopupMenu();
    if (item == BottomNavigationBarItemType.add) {
      if (navigationShell.currentIndex != 0) {
        bottomNavigationBarItemType.value = BottomNavigationBarItemType.home.label;
        navigationShell.goBranch(0);
      }
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (context.mounted) mobileCreateNewPageNotifier.value = ViewLayoutPB.Document;
      });
      return;
    }
    final index = item.branchIndex!;
    if (item == BottomNavigationBarItemType.notification) {
      getIt<ReminderBloc>().add(const ReminderEvent.refresh());
    }
    bottomNavigationBarItemType.value = item.label;
    navigationShell.goBranch(index, initialLocation: index == navigationShell.currentIndex);
  }
}

class _NotificationNavigationBar extends StatelessWidget {
  const _NotificationNavigationBar();

  @override
  Widget build(BuildContext context) {
    return Container(
      // todo: use real height here.
      height: 90,
      decoration: BoxDecoration(
        border: context.border,
        color: context.backgroundColor,
      ),
      padding: const EdgeInsets.only(bottom: 20),
      child: ValueListenableBuilder(
        valueListenable: mSelectedNotificationIds,
        builder: (context, value, child) {
          if (value.isEmpty) {
            // not editable
            return IgnorePointer(
              child: Opacity(
                opacity: 0.3,
                child: child,
              ),
            );
          }

          return child!;
        },
        child: Row(
          children: [
            const HSpace(20),
            Expanded(
              child: NavigationBarButton(
                icon: FlowySvgs.m_notification_action_mark_as_read_s,
                text: LocaleKeys.settings_notifications_action_markAsRead.tr(),
                onTap: () => _onMarkAsRead(context),
              ),
            ),
            const HSpace(16),
            Expanded(
              child: NavigationBarButton(
                icon: FlowySvgs.m_notification_action_archive_s,
                text: LocaleKeys.settings_notifications_action_archive.tr(),
                onTap: () => _onArchive(context),
              ),
            ),
            const HSpace(20),
          ],
        ),
      ),
    );
  }

  void _onMarkAsRead(BuildContext context) {
    if (mSelectedNotificationIds.value.isEmpty) {
      return;
    }

    showToastNotification(
      message: LocaleKeys
          .settings_notifications_markAsReadNotifications_allSuccess
          .tr(),
    );

    getIt<ReminderBloc>()
        .add(ReminderEvent.markAsRead(mSelectedNotificationIds.value));

    mSelectedNotificationIds.value = [];
  }

  void _onArchive(BuildContext context) {
    if (mSelectedNotificationIds.value.isEmpty) {
      return;
    }

    showToastNotification(
      message: LocaleKeys.settings_notifications_archiveNotifications_allSuccess
          .tr(),
    );

    getIt<ReminderBloc>()
        .add(ReminderEvent.archive(mSelectedNotificationIds.value));

    mSelectedNotificationIds.value = [];
  }
}

extension on BuildContext {
  Color get backgroundColor {
    return Theme.of(this).colorScheme.surface.withValues(alpha: .97);
  }

  Color get borderColor {
    return Theme.of(this).dividerColor;
  }

  Border? get border {
    return Border(top: BorderSide(color: borderColor));
  }
}
