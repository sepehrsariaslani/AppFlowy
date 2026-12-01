import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller_builder.dart';
import 'package:appflowy/plugins/database/application/cell/bloc/select_option_cell_bloc.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/widgets/cell_editor/extension.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

/// Tints a List row from the color already assigned to its selected option.
/// This reads the existing cell; it does not change the row or field data.
class ListRowConditionalColor extends StatelessWidget {
  const ListRowConditionalColor({
    super.key,
    required this.databaseController,
    required this.rowId,
    required this.fieldId,
    required this.child,
  });

  final DatabaseController databaseController;
  final String rowId;
  final String fieldId;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return BlocProvider(
      create: (_) => SelectOptionCellBloc(
        cellController: makeCellController(
          databaseController,
          CellContext(fieldId: fieldId, rowId: rowId),
        ).as(),
      ),
      child: BlocBuilder<SelectOptionCellBloc, SelectOptionCellState>(
        buildWhen: (previous, current) =>
            previous.selectedOptions != current.selectedOptions,
        builder: (context, state) {
          final theme = Theme.of(context);
          Color? optionColor;
          if (state.selectedOptions.isNotEmpty) {
            try {
              optionColor = state.selectedOptions.first.color.toColor(context);
            } catch (_) {
              // Keep the row neutral for unknown option colors.
            }
          }
          final background = optionColor == null
              ? Colors.transparent
              : Color.alphaBlend(
                  optionColor.withValues(alpha: .12),
                  theme.colorScheme.surface,
                );

          return Material(
            color: background,
            borderRadius: BorderRadius.circular(
              AppFlowyTheme.of(context).borderRadius.s,
            ),
            child: child,
          );
        },
      ),
    );
  }
}
