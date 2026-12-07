import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/calendar/presentation/toolbar/calendar_layout_setting.dart';
import 'package:appflowy/plugins/database/grid/presentation/gallery_view_settings.dart';
import 'package:appflowy/plugins/database/grid/presentation/layout/sizes.dart';
import 'package:appflowy/plugins/database/widgets/group/database_group.dart';
import 'package:appflowy/plugins/database/widgets/setting/database_layout_selector.dart';
import 'package:appflowy/plugins/database/widgets/setting/setting_property_list.dart';
import 'package:appflowy/plugins/database/widgets/setting/project_database_settings.dart';
import 'package:appflowy/plugins/database/widgets/subgroup/subgroup_view.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';

enum DatabaseSettingAction {
  showProperties,
  showLayout,
  showGroup,
  showCalendarLayout,
  showGalleryLayout,
  showProjectSettings,
  showSubGroup,
}

extension DatabaseSettingActionExtension on DatabaseSettingAction {
  FlowySvgData iconData() {
    switch (this) {
      case DatabaseSettingAction.showProperties:
        return FlowySvgs.multiselect_s;
      case DatabaseSettingAction.showLayout:
        return FlowySvgs.database_layout_s;
      case DatabaseSettingAction.showGroup:
        return FlowySvgs.group_s;
      case DatabaseSettingAction.showCalendarLayout:
        return FlowySvgs.calendar_layout_s;
      case DatabaseSettingAction.showGalleryLayout:
        return FlowySvgs.database_layout_s;
      case DatabaseSettingAction.showProjectSettings:
        return FlowySvgs.settings_s;
      case DatabaseSettingAction.showSubGroup:
        return FlowySvgs.group_s;
    }
  }

  String title() {
    switch (this) {
      case DatabaseSettingAction.showProperties:
        return LocaleKeys.grid_settings_properties.tr();
      case DatabaseSettingAction.showLayout:
        return LocaleKeys.grid_settings_databaseLayout.tr();
      case DatabaseSettingAction.showGroup:
        return LocaleKeys.grid_settings_group.tr();
      case DatabaseSettingAction.showCalendarLayout:
        return LocaleKeys.calendar_settings_name.tr();
      case DatabaseSettingAction.showGalleryLayout:
        return 'databaseGallery.layout'.tr();
      case DatabaseSettingAction.showProjectSettings:
        return 'More settings';
      case DatabaseSettingAction.showSubGroup:
        return 'Sub-groups';
    }
  }

  Widget build(
    BuildContext context,
    DatabaseController databaseController,
    PopoverMutex popoverMutex,
  ) {
    final popover = switch (this) {
      DatabaseSettingAction.showLayout => DatabaseLayoutSelector(
          viewId: databaseController.viewId,
          databaseController: databaseController,
        ),
      DatabaseSettingAction.showGroup => DatabaseGroupList(
          viewId: databaseController.viewId,
          databaseController: databaseController,
          onDismissed: () {},
        ),
      DatabaseSettingAction.showProperties => DatabasePropertyList(
          viewId: databaseController.viewId,
          fieldController: databaseController.fieldController,
        ),
      DatabaseSettingAction.showCalendarLayout => CalendarLayoutSetting(
          databaseController: databaseController,
        ),
      DatabaseSettingAction.showProjectSettings => ProjectDatabaseSettings(controller: databaseController),
      DatabaseSettingAction.showSubGroup => SubgroupView(controller: databaseController),
      DatabaseSettingAction.showGalleryLayout => GalleryViewSettingsPopover(
          key: ObjectKey(databaseController),
          databaseController: databaseController,
        ),
    };

    return AppFlowyPopover(
      triggerActions: PopoverTriggerFlags.click,
      direction: Directionality.of(context) == TextDirection.rtl
        ? PopoverDirection.rightWithTopAligned : PopoverDirection.leftWithTopAligned,
      mutex: popoverMutex,
      margin: EdgeInsets.zero,
      offset: Offset(Directionality.of(context) == TextDirection.rtl ? 8 : -8, 0),
      child: SizedBox(
        height: GridSize.popoverItemHeight,
        child: FlowyButton(
          hoverColor: Theme.of(context).hoverColor,
          radius: BorderRadius.circular(4),
          text: FlowyText(
            this == DatabaseSettingAction.showGalleryLayout &&
                    isListDatabaseView(databaseController.view)
                ? 'databaseList.layout'.tr()
                : this == DatabaseSettingAction.showProjectSettings && context.locale.languageCode == 'fa'
                    ? 'تنظیمات بیشتر' : this == DatabaseSettingAction.showSubGroup && context.locale.languageCode == 'fa'
                    ? 'زیرگروه‌ها' : title(),
            lineHeight: 1.0,
            color: AFThemeExtension.of(context).textColor,
          ),
          leftIcon: FlowySvg(
            iconData(),
            color: Theme.of(context).iconTheme.color,
          ),
          rightIcon: Icon(Directionality.of(context) == TextDirection.rtl
            ? Icons.chevron_left : Icons.chevron_right, size: 16,
            color: Theme.of(context).colorScheme.onSurfaceVariant,),
        ),
      ),
      popupBuilder: (context) => popover,
    );
  }
}
