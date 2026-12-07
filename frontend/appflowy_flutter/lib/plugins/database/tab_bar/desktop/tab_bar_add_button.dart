import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/database/grid/presentation/layout/sizes.dart';
import 'package:appflowy/plugins/database/widgets/database_layout_ext.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/setting_entities.pbenum.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/size.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flowy_infra_ui/style_widget/extension.dart';
import 'package:flutter/material.dart';

class AddDatabaseViewButton extends StatefulWidget {
  const AddDatabaseViewButton({
    super.key,
    required this.onTap,
    required this.onGalleryTap,
    required this.onListTap,
    required this.onTimelineTap,
    required this.onMapTap,
    required this.onChartTap,
    this.onDashboardTap,
    this.onFeedTap,
    this.onFormTap,
  });

  final Function(DatabaseLayoutPB) onTap;
  final VoidCallback onGalleryTap;
  final VoidCallback onListTap;
  final VoidCallback onTimelineTap;
  final VoidCallback onMapTap;
  final VoidCallback onChartTap;
  final VoidCallback? onDashboardTap;
  final VoidCallback? onFeedTap;
  final VoidCallback? onFormTap;

  @override
  State<AddDatabaseViewButton> createState() => _AddDatabaseViewButtonState();
}

class _AddDatabaseViewButtonState extends State<AddDatabaseViewButton> {
  final popoverController = PopoverController();

  @override
  Widget build(BuildContext context) {
    return AppFlowyPopover(
      controller: popoverController,
      constraints: BoxConstraints.loose(const Size(200, 400)),
      direction: PopoverDirection.bottomWithLeftAligned,
      offset: const Offset(0, 8),
      margin: EdgeInsets.zero,
      triggerActions: PopoverTriggerFlags.none,
      child: Padding(
        padding: const EdgeInsetsDirectional.only(
          top: 2.0,
          bottom: 4.0,
          start: 4.0,
        ),
        child: FlowyIconButton(
          width: 28,
          hoverColor: AFThemeExtension.of(context).greyHover,
          onPressed: () => popoverController.show(),
          radius: Corners.s4Border,
          icon: FlowySvg(
            FlowySvgs.add_s,
            color: Theme.of(context).hintColor,
          ),
          iconColorOnHover: Theme.of(context).colorScheme.onSurface,
        ),
      ),
      popupBuilder: (BuildContext context) {
        return TabBarAddButtonAction(
          onTap: (action) {
            popoverController.close();
            widget.onTap(action);
          },
          onGalleryTap: () {
            popoverController.close();
            widget.onGalleryTap();
          },
          onListTap: () {
            popoverController.close();
            widget.onListTap();
          },
          onTimelineTap: () {
            popoverController.close();
            widget.onTimelineTap();
          },
          onMapTap: () {
            popoverController.close();
            widget.onMapTap();
          },
          onChartTap: () {
            popoverController.close();
            widget.onChartTap();
          },
          onFeedTap: widget.onFeedTap == null
              ? null
              : () {
                  popoverController.close();
                  widget.onFeedTap!();
                },
          onFormTap: widget.onFormTap == null ? null : () {
            popoverController.close();
            widget.onFormTap!();
          },
          onDashboardTap: widget.onDashboardTap == null
              ? null
              : () {
                  popoverController.close();
                  widget.onDashboardTap!();
                },
        );
      },
    );
  }
}

class TabBarAddButtonAction extends StatelessWidget {
  const TabBarAddButtonAction({
    super.key,
    required this.onTap,
    required this.onGalleryTap,
    required this.onListTap,
    required this.onTimelineTap,
    required this.onMapTap,
    required this.onChartTap,
    this.onDashboardTap,
    this.onFeedTap,
    this.onFormTap,
  });

  final Function(DatabaseLayoutPB) onTap;
  final VoidCallback onGalleryTap;
  final VoidCallback onListTap;
  final VoidCallback onTimelineTap;
  final VoidCallback onMapTap;
  final VoidCallback onChartTap;
  final VoidCallback? onDashboardTap;
  final VoidCallback? onFeedTap;
  final VoidCallback? onFormTap;

  @override
  Widget build(BuildContext context) {
    final cells = DatabaseLayoutPB.values.map((layout) {
      return TabBarAddButtonActionCell(
        action: layout,
        onTap: onTap,
      );
    }).toList();

    return ListView.separated(
      shrinkWrap: true,
      itemCount: cells.length +
          (onDashboardTap == null ? 5 : 6) +
          (onFeedTap == null ? 0 : 1) + (onFormTap == null ? 0 : 1),
      itemBuilder: (BuildContext context, int index) {
        if (index < cells.length) return cells[index];
        if (onFormTap != null && index == cells.length +
            (onDashboardTap == null ? 5 : 6) + (onFeedTap == null ? 0 : 1)) {
          return _customViewCell(context, label: 'databaseForm.createLinkedForm'.tr(),
            icon: Icons.dynamic_form_outlined, onTap: onFormTap!,);
        }
        if (onFeedTap != null &&
            index == cells.length + (onDashboardTap == null ? 5 : 6)) {
          return _customViewCell(
            context,
            label: 'databaseFeed.createView'.tr(),
            icon: Icons.view_stream_outlined,
            onTap: onFeedTap!,
          );
        }
        if (index == cells.length) {
          return _customViewCell(
            context,
            label: 'databaseGallery.createView'.tr(),
            icon: Icons.photo_library_outlined,
            onTap: onGalleryTap,
          );
        }
        if (index == cells.length + 1) {
          return _customViewCell(
            context,
            label: 'databaseList.createView'.tr(),
            icon: Icons.view_list_outlined,
            onTap: onListTap,
          );
        }
        if (index == cells.length + 2) {
          return _customViewCell(
            context,
            label: 'databaseTimeline.createView'.tr(),
            icon: Icons.view_timeline_outlined,
            onTap: onTimelineTap,
          );
        }
        if (index == cells.length + 3) {
          return _customViewCell(
            context,
            label: 'databaseMap.createView'.tr(),
            icon: Icons.map_outlined,
            onTap: onMapTap,
          );
        }
        if (index == cells.length + 5 && onDashboardTap != null) {
          return _customViewCell(
            context,
            label: 'databaseDashboard.createView'.tr(),
            icon: Icons.dashboard_outlined,
            onTap: onDashboardTap!,
          );
        }
        return _customViewCell(
          context,
          label: 'databaseChart.createView'.tr(),
          icon: Icons.insert_chart_outlined,
          onTap: onChartTap,
        );
      },
      separatorBuilder: (BuildContext context, int index) =>
          VSpace(GridSize.typeOptionSeparatorHeight),
      padding: const EdgeInsets.symmetric(vertical: 4.0),
    );
  }

  Widget _customViewCell(
    BuildContext context, {
    required String label,
    required IconData icon,
    required VoidCallback onTap,
  }) {
    return SizedBox(
      height: GridSize.popoverItemHeight,
      child: FlowyButton(
        hoverColor: AFThemeExtension.of(context).lightGreyHover,
        text: FlowyText(
          label,
          color: AFThemeExtension.of(context).textColor,
        ),
        leftIcon: Icon(
          icon,
          color: Theme.of(context).iconTheme.color,
          size: 18,
        ),
        onTap: onTap,
      ).padding(horizontal: 6.0),
    );
  }
}

class TabBarAddButtonActionCell extends StatelessWidget {
  const TabBarAddButtonActionCell({
    super.key,
    required this.action,
    required this.onTap,
  });

  final DatabaseLayoutPB action;
  final void Function(DatabaseLayoutPB) onTap;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: GridSize.popoverItemHeight,
      child: FlowyButton(
        hoverColor: AFThemeExtension.of(context).lightGreyHover,
        text: FlowyText(
          '${LocaleKeys.grid_createView.tr()} ${action.layoutName}',
          color: AFThemeExtension.of(context).textColor,
        ),
        leftIcon: FlowySvg(
          action.icon,
          color: Theme.of(context).iconTheme.color,
        ),
        onTap: () => onTap(action),
      ).padding(horizontal: 6.0),
    );
  }
}
