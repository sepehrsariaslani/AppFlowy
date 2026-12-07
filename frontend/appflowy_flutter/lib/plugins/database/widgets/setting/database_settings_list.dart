import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/grid/presentation/layout/sizes.dart';
import 'package:appflowy/plugins/database/widgets/setting/database_setting_action.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/setting_entities.pbenum.dart';
import 'package:appflowy_popover/appflowy_popover.dart';
import 'package:flowy_infra_ui/style_widget/scrolling/styled_list.dart';
import 'package:flowy_infra_ui/widget/spacing.dart';
import 'package:flutter/material.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:universal_platform/universal_platform.dart';

class DatabaseSettingsList extends StatefulWidget {
  const DatabaseSettingsList({
    super.key,
    required this.databaseController,
  });

  final DatabaseController databaseController;

  @override
  State<StatefulWidget> createState() => _DatabaseSettingsListState();
}

class _DatabaseSettingsListState extends State<DatabaseSettingsList> {
  final PopoverMutex popoverMutex = PopoverMutex();

  @override
  void dispose() {
    popoverMutex.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isFeed = isFeedDatabaseView(widget.databaseController.view);
    final actions = actionsForDatabaseLayout(
      widget.databaseController.databaseLayout,
      showGallerySettings:
          isGalleryDatabaseView(widget.databaseController.view) ||
          isListDatabaseView(widget.databaseController.view),
    );
    final visibleActions = isNativeGridDatabaseView(widget.databaseController.view)
        ? [...actions, DatabaseSettingAction.showGroup]
        : actions;
    final cells = visibleActions
        .where((action) => !isFeed || action == DatabaseSettingAction.showProperties)
        .map(
          (action) => action.build(
            context,
            widget.databaseController,
            popoverMutex,
          ),
        )
        .toList();

    return ListView.separated(
      shrinkWrap: true,
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
      itemCount: cells.length + 1,
      separatorBuilder: (context, index) =>
          VSpace(GridSize.typeOptionSeparatorHeight),
      physics: StyledScrollPhysics(),
      itemBuilder: (BuildContext context, int index) => index == 0
        ? Padding(padding: const EdgeInsets.fromLTRB(6, 4, 6, 4),
            child: Text('notionUi.viewSettings'.tr(), style: Theme.of(context).textTheme.bodySmall?.copyWith(
              fontWeight: FontWeight.w600, color: Theme.of(context).colorScheme.onSurfaceVariant,),),)
        : cells[index - 1],
    );
  }
}

/// Returns the list of actions that should be shown for the given database layout.
List<DatabaseSettingAction> actionsForDatabaseLayout(
  DatabaseLayoutPB? layout, {
  bool showGallerySettings = false,
}) {
  switch (layout) {
    case DatabaseLayoutPB.Board:
      return [
        DatabaseSettingAction.showProperties,
        DatabaseSettingAction.showLayout,
        if (!UniversalPlatform.isMobile) DatabaseSettingAction.showGroup,
        DatabaseSettingAction.showSubGroup,
        DatabaseSettingAction.showProjectSettings,
      ];
    case DatabaseLayoutPB.Calendar:
      return [
        DatabaseSettingAction.showProperties,
        DatabaseSettingAction.showLayout,
        DatabaseSettingAction.showCalendarLayout,
      ];
    case DatabaseLayoutPB.Grid:
      return [
        DatabaseSettingAction.showProperties,
        DatabaseSettingAction.showLayout,
        if (showGallerySettings && !UniversalPlatform.isMobile)
          DatabaseSettingAction.showGroup,
        if (showGallerySettings) DatabaseSettingAction.showGalleryLayout,
        if (showGallerySettings) DatabaseSettingAction.showSubGroup,
        DatabaseSettingAction.showProjectSettings,
      ];
    default:
      return [];
  }
}
