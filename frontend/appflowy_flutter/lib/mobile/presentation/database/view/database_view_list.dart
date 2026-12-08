import 'package:appflowy/plugins/database/forms/presentation/create_standalone_form_dialog.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/plugins/database/forms/form_standalone_metadata.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/database/mobile_database_insertion.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/mobile/presentation/base/app_bar/app_bar_actions.dart';
import 'package:appflowy/mobile/presentation/bottom_sheet/bottom_sheet.dart';
import 'package:appflowy/mobile/presentation/widgets/widgets.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/tab_bar_bloc.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/header/emoji_icon_widget.dart';
import 'package:appflowy/shared/icon_emoji_picker/flowy_icon_emoji_picker.dart';
import 'package:appflowy/workspace/application/view/view_bloc.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/protobuf.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';

import 'database_view_quick_actions.dart';

/// [MobileDatabaseViewList] shows a list of all the views in the database and
/// adds a button to create a new database view.
class MobileDatabaseViewList extends StatelessWidget {
  const MobileDatabaseViewList({
    super.key,
    this.onCopyViewLink,
    this.allowRenameSelectedView = false,
    this.appearanceControl,
  });

  final Future<void> Function(String viewId)? onCopyViewLink;
  final bool allowRenameSelectedView;
  final Widget? appearanceControl;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<ViewBloc, ViewState>(
      builder: (context, state) {
        final views = [state.view, ...state.view.childViews];
        final tabs = context.watch<DatabaseTabBarBloc>().state;
        final index = tabs.selectedIndex;
        final selected = index >= 0 && index < tabs.tabBars.length ? tabs.tabBars[index] : null;

        return Column(
          children: [
            _Header(
              title: LocaleKeys.grid_settings_viewList.plural(
                context.watch<DatabaseTabBarBloc>().state.tabBars.length,
                namedArgs: {
                  'count':
                      '${context.watch<DatabaseTabBarBloc>().state.tabBars.length}',
                },
              ),
              showBackButton: false,
              useFilledDoneButton: false,
              onDone: (context) => Navigator.pop(context),
            ),
            Expanded(
              child: ListView(
                shrinkWrap: true,
                padding: EdgeInsets.zero,
                children: [
                  ...views.mapIndexed(
                    (index, view) => MobileDatabaseViewListButton(
                      view: view,
                      showTopBorder: index == 0,
                    ),
                  ),
                  if (appearanceControl case final control?) control,
                  if (allowRenameSelectedView &&
                      selected != null &&
                      selected.viewId != tabs.parentView.id &&
                      !selected.view.isLocked &&
                      !state.view.isLocked &&
                      context.watch<PageAccessLevelBloc?>()?.state.isEditable ==
                          true)
                    ListTile(
                      key: const ValueKey('mobile-rename-database-view'),
                      leading: const Icon(Icons.drive_file_rename_outline),
                      title: Text('databaseViewRename.title'.tr()),
                      onTap: () => Navigator.pop(context, selected.viewId),
                    ),
                  if (onCopyViewLink != null && selected != null)
                    ListTile(
                      key: const ValueKey('mobile-copy-database-view-link'),
                      leading: const Icon(Icons.link),
                      title: Text('databaseViewLink.copy'.tr()),
                      onTap: () async {
                        await onCopyViewLink?.call(selected.viewId);
                        if (context.mounted) Navigator.pop(context);
                      },
                    ),
                  const VSpace(20),
                  if (context.watch<PageAccessLevelBloc?>()?.state.isEditable ==
                          true &&
                      !state.view.isLocked)
                    const MobileNewDatabaseViewButton(),
                  VSpace(
                    context.bottomSheetPadding(ignoreViewPadding: false),
                  ),
                ],
              ),
            ),
          ],
        );
      },
    );
  }
}

/// Same header as the one in showMobileBottomSheet, but allows popping the
/// sheet with a value.
class _Header extends StatelessWidget {
  const _Header({
    required this.title,
    required this.showBackButton,
    required this.useFilledDoneButton,
    required this.onDone,
  });

  final String title;
  final bool showBackButton;
  final bool useFilledDoneButton;
  final void Function(BuildContext context) onDone;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 4.0),
      child: SizedBox(
        height: 44.0,
        child: Stack(
          children: [
            if (showBackButton)
              const Align(
                alignment: AlignmentDirectional.centerStart,
                child: AppBarBackButton(),
              ),
            Align(
              child: FlowyText.medium(
                title,
                fontSize: 16.0,
              ),
            ),
            useFilledDoneButton
                ? Align(
                    alignment: AlignmentDirectional.centerEnd,
                    child: AppBarFilledDoneButton(
                      onTap: () => onDone(context),
                    ),
                  )
                : Align(
                    alignment: AlignmentDirectional.centerEnd,
                    child: AppBarDoneButton(
                      onTap: () => onDone(context),
                    ),
                  ),
          ],
        ),
      ),
    );
  }
}

@visibleForTesting
class MobileDatabaseViewListButton extends StatelessWidget {
  const MobileDatabaseViewListButton({
    super.key,
    required this.view,
    required this.showTopBorder,
  });

  final ViewPB view;
  final bool showTopBorder;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<DatabaseTabBarBloc, DatabaseTabBarState>(
      builder: (context, state) {
        final index =
            state.tabBars.indexWhere((tabBar) => tabBar.viewId == view.id);
        final isSelected = index == state.selectedIndex;
        return FlowyOptionTile.text(
          text: view.name,
          onTap: () {
            context
                .read<DatabaseTabBarBloc>()
                .add(DatabaseTabBarEvent.selectView(view.id));
          },
          leftIcon: _buildViewIconButton(context, view),
          trailing: _trailing(
            context,
            state.tabBarControllerByViewId[view.id]!.controller,
            isSelected,
          ),
          showTopBorder: showTopBorder,
        );
      },
    );
  }

  Widget _buildViewIconButton(BuildContext context, ViewPB view) {
    final iconData = view.icon.toEmojiIconData();
    Widget icon;
    if (isStandaloneFormView(view)) {
      icon = Icon(Icons.dynamic_form_outlined, size: 18, color: Theme.of(context).iconTheme.color);
    } else if (isFeedDatabaseView(view)) {
      icon = Icon(Icons.view_stream_outlined,
          size: 18, color: Theme.of(context).iconTheme.color,);
    } else if (isTimelineDatabaseView(view)) {
      icon = Icon(
        Icons.view_timeline_outlined,
        size: 18,
        color: Theme.of(context).iconTheme.color,
      );
    } else if (isMapDatabaseView(view)) {
      icon = Icon(Icons.map_outlined,
          size: 18, color: Theme.of(context).iconTheme.color,);
    } else if (iconData.isEmpty || iconData.type != FlowyIconType.icon) {
      icon = view.defaultIcon();
    } else {
      icon = RawEmojiIconWidget(
        emoji: iconData,
        emojiSize: 14.0,
        enableColor: false,
      );
    }
    return SizedBox.square(
      dimension: 20.0,
      child: icon,
    );
  }

  Widget _trailing(
    BuildContext context,
    DatabaseController databaseController,
    bool isSelected,
  ) {
    final more = FlowyIconButton(
      icon: FlowySvg(
        FlowySvgs.three_dots_s,
        size: const Size.square(20),
        color: Theme.of(context).hintColor,
      ),
      onPressed: () {
        showMobileBottomSheet(
          context,
          showDragHandle: true,
          backgroundColor: AFThemeExtension.of(context).background,
          builder: (_) {
            return BlocProvider<ViewBloc>(
              create: (_) =>
                  ViewBloc(view: view)..add(const ViewEvent.initial()),
              child: MobileDatabaseViewQuickActions(
                view: view,
                databaseController: databaseController,
              ),
            );
          },
        );
      },
    );
    if (isSelected) {
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const FlowySvg(
            FlowySvgs.m_blue_check_s,
            size: Size.square(20),
            blendMode: BlendMode.dst,
          ),
          const HSpace(8),
          more,
        ],
      );
    } else {
      return more;
    }
  }
}

class MobileNewDatabaseViewButton extends StatelessWidget {
  const MobileNewDatabaseViewButton({super.key});
  @override
  Widget build(BuildContext context) {
    return FlowyOptionTile.text(
      text: LocaleKeys.grid_settings_createView.tr(),
      textColor: Theme.of(context).colorScheme.onSurfaceVariant,
      leftIcon: FlowySvg(FlowySvgs.add_s, size: const Size.square(20)),
      onTap: () async {
        final access = context.read<PageAccessLevelBloc?>();
        final bloc = context.read<DatabaseTabBarBloc>();
        if (access?.state.isEditable != true ||
            context.read<ViewBloc>().state.view.isLocked) {
          return;
        }
        final result =
            await showMobileBottomSheet<(MobileDatabaseKind, String)>(
          context,
          showDragHandle: true,
          builder: (_) => const MobileCreateDatabaseView(),
        );
        if (!context.mounted ||
            bloc.isClosed ||
            result == null ||
            access?.state.isEditable != true ||
            context.read<ViewBloc>().state.view.isLocked) {
          return;
        }
        final kind = result.$1;
        final name = result.$2.isEmpty ? kind.label : result.$2;
        switch (kind) {
          case MobileDatabaseKind.table:
            bloc.add(
                DatabaseTabBarEvent.createView(DatabaseLayoutPB.Grid, name),);
          case MobileDatabaseKind.board:
            bloc.add(
                DatabaseTabBarEvent.createView(DatabaseLayoutPB.Board, name),);
          case MobileDatabaseKind.calendar:
            bloc.add(DatabaseTabBarEvent.createView(
                DatabaseLayoutPB.Calendar, name,),);
          case MobileDatabaseKind.list:
            await bloc.createListView(name);
          case MobileDatabaseKind.gallery:
            await bloc.createGalleryView(name);
          case MobileDatabaseKind.timeline:
            await bloc.createTimelineView(name);
          case MobileDatabaseKind.feed:
            await bloc.createFeedView(name);
          case MobileDatabaseKind.chart:
            await bloc.createChartView(name);
          case MobileDatabaseKind.dashboard:
            await bloc.createDashboardView(name);
          case MobileDatabaseKind.form:
            final created = await showDatabaseFeatureDialog<ViewPB>(
              context: context,
              builder: (_) => CreateStandaloneFormDialog(
                sourceViewId: bloc.state.parentView.id, linked: true, initialName: name,
              ),
            );
            if (created != null && !bloc.isClosed) bloc.add(DatabaseTabBarEvent.selectView(created.id));
          case MobileDatabaseKind.map:
            await bloc.createMapView(name);
        }
      },
    );
  }
}

class MobileCreateDatabaseView extends StatefulWidget {
  const MobileCreateDatabaseView({super.key});
  @override
  State<MobileCreateDatabaseView> createState() =>
      _MobileCreateDatabaseViewState();
}

class _MobileCreateDatabaseViewState extends State<MobileCreateDatabaseView> {
  final controller = TextEditingController();
  MobileDatabaseKind kind = MobileDatabaseKind.table;
  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return ConstrainedBox(
      constraints:
          BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .65),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          _Header(
            title: LocaleKeys.grid_settings_createView.tr(),
            showBackButton: true,
            useFilledDoneButton: true,
            onDone: (context) => context.pop((kind, controller.text.trim())),
          ),
          Flexible(
            child: ListView(
              shrinkWrap: true,
              padding: const EdgeInsetsDirectional.fromSTEB(12, 8, 12, 12),
              children: [
                TextField(
                  controller: controller,
                  decoration: InputDecoration(
                    hintText: LocaleKeys.grid_title_placeholder.tr(),
                    border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(8),),
                  ),
                ),
                const SizedBox(height: 12),
                for (final candidate in MobileDatabaseKind.values)
                  ListTile(
                    minTileHeight: 48,
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(6),),
                    leading: Icon(
                        switch (candidate) {
                          MobileDatabaseKind.table =>
                            Icons.table_chart_outlined,
                          MobileDatabaseKind.board =>
                            Icons.view_kanban_outlined,
                          MobileDatabaseKind.calendar =>
                            Icons.calendar_today_outlined,
                          MobileDatabaseKind.list => Icons.view_list_outlined,
                          MobileDatabaseKind.gallery =>
                            Icons.photo_library_outlined,
                          MobileDatabaseKind.timeline =>
                            Icons.view_timeline_outlined,
                          MobileDatabaseKind.feed => Icons.view_stream_outlined,
                          MobileDatabaseKind.chart =>
                            Icons.insert_chart_outlined,
                          MobileDatabaseKind.dashboard =>
                            Icons.dashboard_outlined,
                          MobileDatabaseKind.map => Icons.map_outlined,
                           MobileDatabaseKind.form => Icons.dynamic_form_outlined,
                        },
                        size: 20,),
                    title: Text(candidate.label),
                    trailing: candidate == kind
                        ? Icon(Icons.check, color: colors.primary, size: 20)
                        : null,
                    selected: candidate == kind,
                    selectedTileColor: colors.surfaceContainerHighest,
                    onTap: () => setState(() => kind = candidate),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
