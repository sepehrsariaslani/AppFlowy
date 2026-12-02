import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/forms/presentation/database_form_dialog.dart';
import 'package:appflowy/plugins/database/grid/application/filter/filter_editor_bloc.dart';
import 'package:appflowy/plugins/database/grid/application/sort/sort_editor_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_page.dart';
import 'package:appflowy/plugins/database/templates/presentation/database_templates_dialog.dart';
import 'package:appflowy/plugins/database/widgets/setting/setting_button.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/mention/mention_page_block.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:provider/provider.dart';

import 'filter_button.dart';
import 'grid_view_settings.dart';
import 'sort_button.dart';
import 'view_database_button.dart';

class GridSettingBar extends StatelessWidget {
  const GridSettingBar({
    super.key,
    required this.controller,
    required this.toggleExtension,
  });

  final DatabaseController controller;
  final ToggleExtensionNotifier toggleExtension;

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
        BlocProvider(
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
          final isReference =
              Provider.of<ReferenceState?>(context)?.isReference ?? false;
          final view = controller.view;
          final isNativeGrid = view.layout == ViewLayoutPB.Grid &&
              !isFeedDatabaseView(view) &&
              !isGalleryDatabaseView(view) &&
              !isListDatabaseView(view) &&
              !isTimelineDatabaseView(view) &&
              !isChartDatabaseView(view) &&
              !isDashboardDatabaseView(view) &&
              !isMapDatabaseView(view);
          return SizedBox(
            height: 20,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                DatabaseFormActionButton(controller: controller),
                const HSpace(2),
                DatabaseTemplatesActionButton(controller: controller),
                const HSpace(2),
                FilterButton(toggleExtension: toggleExtension),
                const HSpace(2),
                SortButton(toggleExtension: toggleExtension),
                if (isNativeGrid) ...[
                  const HSpace(2),
                  GridViewSettingsButton(databaseController: controller),
                ],
                if (isReference) ...[
                  const HSpace(2),
                  ViewDatabaseButton(view: controller.view),
                ],
                const HSpace(2),
                SettingButton(databaseController: controller),
              ],
            ),
          );
        },
      ),
    );
  }
}
