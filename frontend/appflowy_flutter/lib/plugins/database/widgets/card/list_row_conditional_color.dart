import 'dart:async';

import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller_builder.dart';
import 'package:appflowy/plugins/database/application/cell/bloc/select_option_cell_bloc.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/domain/list_checkbox_tint.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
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

/// A counterpart to the Web List's checkbox color display; never writes cells.
class ListRowCheckboxConditionalColor extends StatefulWidget {
  const ListRowCheckboxConditionalColor({
    super.key,
    required this.databaseController,
    required this.rowId,
    required this.fieldId,
    required this.matchUnchecked,
    required this.child,
  });

  final DatabaseController databaseController;
  final String rowId;
  final String fieldId;
  final bool matchUnchecked;
  final Widget child;

  @override
  State<ListRowCheckboxConditionalColor> createState() =>
      _ListRowCheckboxConditionalColorState();
}

class _ListRowCheckboxConditionalColorState
    extends State<ListRowCheckboxConditionalColor> {
  late final CheckboxCellController _controller;
  VoidCallback? _listener;
  bool? _checked;

  @override
  void initState() {
    super.initState();
    _controller = makeCellController(
      widget.databaseController,
      CellContext(fieldId: widget.fieldId, rowId: widget.rowId),
    ).as();
    _listener = _controller.addListener(
      onCellChanged: (cell) {
        final next = cell?.isChecked;
        if (!mounted || next == _checked) return;
        setState(() => _checked = next);
      },
    );
    _checked = _controller.getCellData()?.isChecked;
  }

  @override
  void dispose() {
    final listener = _listener;
    if (listener != null) {
      _controller.removeListener(onCellChanged: listener);
    }
    unawaited(_controller.dispose());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tint = listCheckboxTint(
      checked: _checked,
      matchUnchecked: widget.matchUnchecked,
    );
    final color = switch (tint) {
      ListCheckboxTint.checked => SelectOptionColorPB.Green.toColor(context),
      ListCheckboxTint.unchecked => SelectOptionColorPB.Yellow.toColor(context),
      null => null,
    };
    return Material(
      color: color == null
          ? Colors.transparent
          : Color.alphaBlend(
              color.withValues(alpha: .12),
              Theme.of(context).colorScheme.surface,
            ),
      borderRadius: BorderRadius.circular(
        AppFlowyTheme.of(context).borderRadius.s,
      ),
      child: widget.child,
    );
  }
}
