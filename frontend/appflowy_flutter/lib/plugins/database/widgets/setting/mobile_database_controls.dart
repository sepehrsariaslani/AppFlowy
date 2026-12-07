import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/mobile/presentation/bottom_sheet/bottom_sheet.dart';
import 'package:appflowy/mobile/presentation/database/view/database_field_list.dart';
import 'package:appflowy/mobile/presentation/database/view/database_filter_bottom_sheet.dart';
import 'package:appflowy/mobile/presentation/database/view/database_sort_bottom_sheet.dart';
import 'package:appflowy/mobile/presentation/bottom_sheet/show_transition_bottom_sheet.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/grid/application/filter/filter_editor_bloc.dart';
import 'package:appflowy/plugins/database/grid/application/sort/sort_editor_bloc.dart';
import 'package:appflowy/plugins/database/widgets/group/database_group.dart';
import 'package:appflowy/workspace/application/view/view_bloc.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

enum MobileDatabaseControlFeatures { sort, filter, group }

class MobileDatabaseControls extends StatelessWidget {
  const MobileDatabaseControls({
    super.key,
    required this.controller,
    required this.features,
  });

  final DatabaseController controller;
  final List<MobileDatabaseControlFeatures> features;

  @override
  Widget build(BuildContext context) {
    return MultiBlocProvider(
      providers: [
        BlocProvider(
          create: (context) => FilterEditorBloc(
            viewId: controller.viewId,
            fieldController: controller.fieldController,
            databaseController: controller,
          ),
        ),
        BlocProvider<SortEditorBloc>(
          create: (context) => SortEditorBloc(
            viewId: controller.viewId,
            fieldController: controller.fieldController,
            databaseController: controller,
          ),
        ),
      ],
      child: ValueListenableBuilder<bool>(
        valueListenable: controller.isLoading,
        builder: (context, isLoading, child) {
          if (isLoading) {
            return const SizedBox.shrink();
          }

          return SeparatedRow(
            separatorBuilder: () => const HSpace(8.0),
            children: [
              if (features.contains(MobileDatabaseControlFeatures.sort))
                _DatabaseControlButton(
                  icon: FlowySvgs.sort_ascending_s,
                  label: LocaleKeys.grid_settings_sort.tr(),
                  count: context.watch<SortEditorBloc>().state.sorts.length,
                  onTap: () => _showEditSortPanelFromToolbar(
                    context,
                    controller,
                  ),
                ),
              if (features.contains(MobileDatabaseControlFeatures.filter))
                _DatabaseControlButton(
                  icon: FlowySvgs.filter_s,
                  label: LocaleKeys.grid_settings_filter.tr(),
                  count: context.watch<FilterEditorBloc>().state.filters.length,
                  onTap: () => _showEditFilterPanelFromToolbar(
                    context,
                    controller,
                  ),
                ),
              if (features.contains(MobileDatabaseControlFeatures.group))
                ValueListenableBuilder<int>(
                  valueListenable: controller.computedGroupsRevision,
                  builder: (context, _, __) => _DatabaseControlButton(
                    icon: FlowySvgs.group_s,
                    label: LocaleKeys.grid_settings_group.tr(),
                    count: controller.hasComputedGrouping ? 1 : 0,
                    onTap: () => _showComputedGroupPanel(context, controller),
                  ),
                ),
              _DatabaseControlButton(
                icon: FlowySvgs.m_field_hide_s,
                label: LocaleKeys.grid_settings_properties.tr(),
                onTap: () => _showDatabaseFieldListFromToolbar(
                  context,
                  controller,
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

void _showComputedGroupPanel(
  BuildContext context,
  DatabaseController databaseController,
) {
  showTransitionMobileBottomSheet<void>(
    context,
    showHeader: true,
    showCloseButton: true,
    title: LocaleKeys.grid_settings_group.tr(),
    builder: (sheetContext) => DatabaseGroupList(
      viewId: databaseController.viewId,
      databaseController: databaseController,
      onDismissed: () => Navigator.of(sheetContext).pop(),
    ),
  );
}

class _DatabaseControlButton extends StatelessWidget {
  const _DatabaseControlButton({
    required this.onTap,
    required this.icon,
    required this.label,
    this.count = 0,
  });

  final VoidCallback onTap;
  final FlowySvgData icon;
  final String label;
  final int count;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Tooltip(
      message: label,
      child: Semantics(
        button: true, label: label,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(6),
          child: Container(
            constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              FlowySvg(icon, size: const Size.square(20),
                color: count > 0 ? colors.primary : colors.onSurface,),
              if (count > 0) ...[
                const SizedBox(width: 2),
                Text('$count', style: TextStyle(color: colors.primary)),
              ],
            ],),
          ),
        ),
      ),
    );
  }
}

void _showDatabaseFieldListFromToolbar(
  BuildContext context,
  DatabaseController databaseController,
) {
  final access = context.read<PageAccessLevelBloc?>();
  if (access?.state.isEditable != true) return;
  showTransitionMobileBottomSheet(
    context,
    showHeader: true,
    showBackButton: true,
    title: LocaleKeys.grid_settings_properties.tr(),
    builder: (_) {
      return BlocProvider.value(
        value: context.read<ViewBloc>(),
        child: MobileDatabaseFieldList(
          databaseController: databaseController,
          canCreate: true,
        ),
      );
    },
  );
}

void _showEditSortPanelFromToolbar(
  BuildContext context,
  DatabaseController databaseController,
) {
  showMobileBottomSheet(
    context,
    showDragHandle: true,
    showDivider: false,
    useSafeArea: false,
    backgroundColor: AFThemeExtension.of(context).background,
    builder: (_) {
      return BlocProvider.value(
        value: context.read<SortEditorBloc>(),
        child: const MobileSortEditor(),
      );
    },
  );
}

void _showEditFilterPanelFromToolbar(
  BuildContext context,
  DatabaseController databaseController,
) {
  showMobileBottomSheet(
    context,
    showDragHandle: true,
    showDivider: false,
    useSafeArea: false,
    backgroundColor: AFThemeExtension.of(context).background,
    builder: (_) {
      return MultiBlocProvider(
        providers: [
          BlocProvider.value(value: context.read<FilterEditorBloc>()),
          BlocProvider(
            create: (_) => PageAccessLevelBloc(view: databaseController.view)
              ..add(const PageAccessLevelEvent.initial()),
          ),
        ],
        child: const MobileFilterEditor(),
      );
    },
  );
}
