import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/plugins/database/tab_bar/database_view_clipboard.dart';
import 'package:appflowy/plugins/database/tab_bar/database_view_rename.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/mobile/presentation/bottom_sheet/show_transition_bottom_sheet.dart';
import 'package:appflowy/mobile/presentation/database/view/database_view_list.dart';
import 'package:appflowy/plugins/database/application/tab_bar_bloc.dart';
import 'package:appflowy/plugins/database/board/presentation/board_view_settings.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/grid/presentation/gallery_view_settings.dart';
import 'package:appflowy/plugins/database/tab_bar/mobile/mobile_open_mode_settings.dart';
import 'package:appflowy/plugins/database/templates/presentation/database_templates_dialog.dart';
import 'package:appflowy/plugins/database/widgets/setting/mobile_database_controls.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/header/emoji_icon_widget.dart';
import 'package:appflowy/shared/icon_emoji_picker/flowy_icon_emoji_picker.dart';
import 'package:appflowy/workspace/application/view/view_bloc.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:collection/collection.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class MobileTabBarHeader extends StatelessWidget {
  const MobileTabBarHeader({super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(12, 8, 12, 4),
      child: LayoutBuilder(builder: (context, constraints) {
        final controls = BlocBuilder<DatabaseTabBarBloc, DatabaseTabBarState>(
          builder: (context, state) {
            final currentView = state.tabBars.firstWhereIndexedOrNull(
              (index, tabBar) => index == state.selectedIndex,
            );

            if (currentView == null) {
              return const SizedBox.shrink();
            }

            final controller =
                state.tabBarControllerByViewId[currentView.viewId]?.controller;
            if (controller == null) return const SizedBox.shrink();
            final actions = Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (isGalleryDatabaseView(currentView.view) ||
                    isListDatabaseView(currentView.view)) ...[
                  FlowyIconButton(
                    tooltipText: isListDatabaseView(currentView.view)
                        ? 'databaseList.layout'.tr()
                        : 'databaseGallery.layout'.tr(),
                    width: 36,
                    height: 36,
                    icon: const Icon(Icons.tune, size: 20),
                    onPressed: () => showTransitionMobileBottomSheet<void>(
                      context,
                      showHeader: true,
                      showCloseButton: true,
                      title: isListDatabaseView(currentView.view)
                          ? 'databaseList.layout'.tr()
                          : 'databaseGallery.layout'.tr(),
                      builder: (_) => GalleryViewSettingsPopover(
                        key: ObjectKey(controller),
                        databaseController: controller,
                        useFullWidth: true,
                      ),
                    ),
                  ),
                  const HSpace(4),
                ],
                if (MobileOpenModeSettings.supports(currentView.view)) ...[
                  FlowyIconButton(
                    tooltipText: 'databaseFeed.openPagesIn'.tr(),
                    width: 36,
                    height: 36,
                    icon: const Icon(Icons.open_in_new, size: 20),
                    onPressed: () => showTransitionMobileBottomSheet<void>(
                      context,
                      showHeader: true,
                      showCloseButton: true,
                      title: 'databaseFeed.openPagesIn'.tr(),
                      builder: (_) => currentView.layout == ViewLayoutPB.Board
                          ? BoardViewSettingsPanel(
                              databaseController: controller,
                            )
                          : MobileOpenModeSettings(
                              viewId: currentView.viewId,
                              databaseController: controller,
                            ),
                    ),
                  ),
                  const HSpace(4),
                ],
                DatabaseTemplatesActionButton(controller: controller),
                const HSpace(4),
                MobileDatabaseControls(
                  controller: controller,
                  features: switch (currentView.layout) {
                    ViewLayoutPB.Board || ViewLayoutPB.Calendar => [
                        MobileDatabaseControlFeatures.filter,
                      ],
                    ViewLayoutPB.Grid => [
                        MobileDatabaseControlFeatures.sort,
                        MobileDatabaseControlFeatures.filter,
                        if (isNativeGridDatabaseView(currentView.view))
                          MobileDatabaseControlFeatures.group,
                      ],
                    _ => [],
                  },
                ),
              ],
            );
            // Check the selected view's access for all layouts.
            return BlocProvider<PageAccessLevelBloc>(
              key: ValueKey('feed-access-${currentView.viewId}'),
              create: (_) => PageAccessLevelBloc(view: currentView.view)
                ..add(const PageAccessLevelEvent.initial()),
              child: Builder(builder: (context) {
                final access = context.watch<PageAccessLevelBloc>().state;
                if (access.isLoadingLockStatus ||
                    access.isLocked ||
                    (access.accessLevel != ShareAccessLevel.readAndWrite &&
                        access.accessLevel != ShareAccessLevel.fullAccess)) {
                  return const SizedBox.shrink();
                }
                return actions;
              }),
            );
          },
        );
        if (constraints.maxWidth < 480) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const _DatabaseViewSelectorButton(),
              SingleChildScrollView(
                  scrollDirection: Axis.horizontal, child: controls),
            ],
          );
        }
        return Row(children: [
          const Expanded(child: _DatabaseViewSelectorButton()),
          const SizedBox(width: 8),
          controls,
        ]);
      }),
    );
  }
}

class _DatabaseViewSelectorButton extends StatelessWidget {
  const _DatabaseViewSelectorButton();

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<DatabaseTabBarBloc, DatabaseTabBarState>(
      builder: (context, state) {
        final tabBar = state.tabBars.firstWhereIndexedOrNull(
          (index, tabBar) => index == state.selectedIndex,
        );

        if (tabBar == null) {
          return const SizedBox.shrink();
        }

        final canCopyLink = showDatabaseViewCopyLink(context);
        final canRename = showDatabaseViewRename(context);

        return TextButton(
          style: ButtonStyle(
            padding: const WidgetStatePropertyAll(
              EdgeInsetsDirectional.fromSTEB(12, 8, 8, 8),
            ),
            maximumSize: const WidgetStatePropertyAll(Size(200, 48)),
            minimumSize: const WidgetStatePropertyAll(Size(48, 44)),
            shape: const WidgetStatePropertyAll(
              RoundedRectangleBorder(
                borderRadius: BorderRadius.all(Radius.circular(6)),
              ),
            ),
            backgroundColor: WidgetStatePropertyAll(
              Theme.of(context).colorScheme.surfaceContainerLow,
            ),
            overlayColor: WidgetStatePropertyAll(
              Theme.of(context).colorScheme.onSurface.withValues(alpha: .08),
            ),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              _buildViewIconButton(context, tabBar.view),
              const HSpace(6),
              Flexible(
                child: FlowyText.medium(
                  tabBar.view.nameOrDefault,
                  fontSize: 14,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              const HSpace(8),
              const FlowySvg(
                FlowySvgs.arrow_tight_s,
                size: Size.square(10),
              ),
            ],
          ),
          onPressed: () async {
            final renameId = await showTransitionMobileBottomSheet<String>(
              context,
              showDivider: false,
              builder: (_) {
                return MultiBlocProvider(
                  providers: [
                    BlocProvider<ViewBloc>.value(
                      value: context.read<ViewBloc>(),
                    ),
                    BlocProvider<DatabaseTabBarBloc>.value(
                      value: context.read<DatabaseTabBarBloc>(),
                    ),
                    if (context.read<PageAccessLevelBloc?>() case final access?)
                      BlocProvider<PageAccessLevelBloc>.value(value: access),
                  ],
                  child: MobileDatabaseViewList(
                    allowRenameSelectedView: canRename,
                    onCopyViewLink: canCopyLink
                        ? (id) => copyDatabaseViewLink(context, id)
                        : null,
                  ),
                );
              },
            );
            if (renameId != null && context.mounted) {
              await renameSelectedDatabaseView(context, renameId);
            }
          },
        );
      },
    );
  }

  Widget _buildViewIconButton(BuildContext context, ViewPB view) {
    final iconData = view.icon.toEmojiIconData();
    if (isTimelineDatabaseView(view)) {
      return Icon(
        Icons.view_timeline_outlined,
        size: 16,
        color: Theme.of(context).iconTheme.color,
      );
    }
    if (isFeedDatabaseView(view)) {
      return Icon(Icons.view_stream_outlined,
          size: 16, color: Theme.of(context).iconTheme.color);
    }
    if (isGalleryDatabaseView(view) || isListDatabaseView(view)) {
      return Icon(
        isGalleryDatabaseView(view)
            ? Icons.photo_library_outlined
            : Icons.view_list_outlined,
        size: 16,
        color: Theme.of(context).iconTheme.color,
      );
    }
    if (isChartDatabaseView(view)) {
      return Icon(
        Icons.insert_chart_outlined,
        size: 16,
        color: Theme.of(context).iconTheme.color,
      );
    }
    if (isMapDatabaseView(view)) {
      return Icon(Icons.map_outlined,
          size: 16, color: Theme.of(context).iconTheme.color);
    }
    if (iconData.isEmpty || iconData.type != FlowyIconType.icon) {
      return SizedBox.square(
        dimension: 16.0,
        child: view.defaultIcon(),
      );
    }
    return RawEmojiIconWidget(
      emoji: iconData,
      emojiSize: 16,
    );
  }
}
