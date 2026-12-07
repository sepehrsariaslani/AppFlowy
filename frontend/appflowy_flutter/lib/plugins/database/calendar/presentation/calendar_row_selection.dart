import 'dart:async';

import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/plugins/database/domain/bulk_cell_service.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_bulk_editor.dart';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/calendar/application/calendar_bloc.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class CalendarRowSelectionController extends ChangeNotifier {
  bool _isSelecting = false;
  final Set<String> _selectedRowIds = {};

  bool get isSelecting => _isSelecting;
  Set<String> get selectedRowIds => Set.unmodifiable(_selectedRowIds);

  void start() {
    if (_isSelecting) return;
    _isSelecting = true;
    notifyListeners();
  }

  void finish() {
    if (!_isSelecting && _selectedRowIds.isEmpty) return;
    _isSelecting = false;
    _selectedRowIds.clear();
    notifyListeners();
  }

  void toggle(String rowId) {
    if (!_isSelecting) return;
    if (!_selectedRowIds.add(rowId)) _selectedRowIds.remove(rowId);
    notifyListeners();
  }

  void clearSelection() {
    if (_selectedRowIds.isEmpty) return;
    _selectedRowIds.clear();
    notifyListeners();
  }

  void retainRows(Set<String> rowIds) {
    final staleRows = _selectedRowIds
        .where((rowId) => !rowIds.contains(rowId))
        .toList();
    if (staleRows.isEmpty) return;
    _selectedRowIds.removeAll(staleRows);
    notifyListeners();
  }

  void completeDeletion(Iterable<String> rowIds) {
    _selectedRowIds.removeAll(rowIds);
    if (_selectedRowIds.isEmpty) _isSelecting = false;
    notifyListeners();
  }
}

class CalendarRowSelectionScope
    extends InheritedNotifier<CalendarRowSelectionController> {
  const CalendarRowSelectionScope({
    super.key,
    required CalendarRowSelectionController controller,
    required super.child,
  }) : super(notifier: controller);

  static CalendarRowSelectionController? maybeOf(BuildContext context) =>
      context
          .dependOnInheritedWidgetOfExactType<CalendarRowSelectionScope>()
          ?.notifier;
}

class CalendarRowSelectionToolbar extends StatefulWidget {
  const CalendarRowSelectionToolbar({
    super.key,
    required this.controller,
    required this.canSelectRows,
  });

  final CalendarRowSelectionController controller;
  final bool canSelectRows;

  @override
  State<CalendarRowSelectionToolbar> createState() =>
      _CalendarRowSelectionToolbarState();
}

class _CalendarRowSelectionToolbarState
    extends State<CalendarRowSelectionToolbar> {
  bool _deleting = false;
  bool _editing = false;
  bool get _busy => _deleting || _editing;

  Future<void> _editSelected() async {
    if (_busy || !widget.canSelectRows) return;
    final controller = widget.controller;
    final selected = controller.selectedRowIds;
    final bloc = context.read<CalendarBloc>();
    final viewId = bloc.viewId;
    bool stillValid() => mounted && !bloc.isClosed && bloc.viewId == viewId &&
        widget.canSelectRows && identical(controller, widget.controller) &&
        BulkCellValues.sameSelection(selected, controller.selectedRowIds);
    setState(() => _editing = true);
    try {
      await showDatabaseBulkEdit(context: context, viewId: viewId,
        selected: selected, stillValid: stillValid,);
    } finally {
      if (mounted) setState(() => _editing = false);
    }
  }

  Future<bool> _canDelete() async {
    try {
      final viewId = context.read<CalendarBloc>().viewId;
      final result = await ViewBackendService.getView(viewId);
      final view = result.fold((value) => value, (_) => null);
      if (view == null || view.isLocked) return false;
      final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
        viewId,
        failOnLookupError: true,
      );
      return access.fold(
        (level) => level == ShareAccessLevel.fullAccess ||
            level == ShareAccessLevel.readAndWrite,
        (_) => false,
      );
    } catch (_) {
      return false;
    }
  }

  Future<void> _deleteSelectedRows(Set<String> confirmedRowIds) async {
    if (_busy || confirmedRowIds.isEmpty) return;
    setState(() => _deleting = true);
    try {
      if (!await _canDelete()) {
        if (mounted) {
          ScaffoldMessenger.maybeOf(context)?.showSnackBar(
            SnackBar(content: Text('databaseFeed.readOnly'.tr())),
          );
        }
        return;
      }

      if (!mounted) return;
      final viewId = context.read<CalendarBloc>().viewId;
      final rowIds = confirmedRowIds
          .intersection(widget.controller.selectedRowIds)
          .toList();
      if (rowIds.isEmpty) return;
      final result = await RowBackendService.deleteRows(viewId, rowIds);
      if (!mounted) return;
      if (result.isFailure) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          SnackBar(content: Text('notionParity.saveFailed'.tr())),
        );
        return;
      }
      widget.controller.completeDeletion(rowIds);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          SnackBar(content: Text('notionParity.saveFailed'.tr())),
        );
      }
    } finally {
      if (mounted) setState(() => _deleting = false);
    }
  }

  void _confirmDelete() {
    final confirmedRowIds = widget.controller.selectedRowIds;
    if (_busy || confirmedRowIds.isEmpty) return;
    showCancelAndDeleteDialog(
      context: context,
      title: 'grid.row.delete'.tr(),
      description: 'grid.row.deleteSelectedRowsPrompt'.tr(),
      confirmLabel: 'grid.row.delete'.tr(),
      closeOnAction: true,
      onDelete: () => unawaited(_deleteSelectedRows(confirmedRowIds)),
    );
  }

  @override
  Widget build(BuildContext context) => Theme(
    data: databaseFeatureTheme(context),
    child: Builder(builder: _buildToolbar),
  );

  Widget _buildToolbar(BuildContext context) {
    final controller =
        CalendarRowSelectionScope.maybeOf(context) ?? widget.controller;
    final isSelecting = controller.isSelecting;
    final selectedCount = controller.selectedRowIds.length;
    if (!isSelecting) {
      return Align(
        alignment: AlignmentDirectional.centerStart,
        child: TextButton.icon(
          onPressed: widget.canSelectRows ? controller.start : null,
          icon: const Icon(Icons.checklist, size: 18),
          label: Text('grid.row.selectRows'.tr()),
        ),
      );
    }

    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(8, 2, 8, 4),
      child: Wrap(
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 4,
        children: [
          Text('grid.row.selectedRowsCount'
              .tr(args: [selectedCount.toString()]),),
          IconButton(
            tooltip: 'grid.row.clearSelection'.tr(),
            onPressed: _busy ? null : controller.clearSelection,
            icon: const Icon(Icons.deselect),
          ),
          if (selectedCount > BulkCellValues.maxRows)
            Text(bulkText(context, 'سقف ویرایش گروهی: ۱۰۰۰ ردیف', 'Bulk edit limit: 1,000 rows')),
          TextButton.icon(
            onPressed: _busy || !widget.canSelectRows || selectedCount == 0 ||
                selectedCount > BulkCellValues.maxRows ? null : _editSelected,
            icon: _editing ? const SizedBox.square(dimension: 16,
              child: CircularProgressIndicator(strokeWidth: 2),) : const Icon(Icons.edit_outlined, size: 18),
            label: Text(bulkText(context, 'ویرایش گروهی', 'Bulk edit')),
          ),
          IconButton(
            tooltip: 'grid.row.delete'.tr(),
            onPressed: _busy || !widget.canSelectRows || selectedCount == 0 ? null : _confirmDelete,
            icon: _deleting
                ? const SizedBox.square(
                    dimension: 18,
                    child: CircularProgressIndicator.adaptive(strokeWidth: 2),
                  )
                : const Icon(Icons.delete_outline),
          ),
          TextButton(
            onPressed: _busy ? null : controller.finish,
            child: Text('grid.row.doneSelecting'.tr()),
          ),
        ],
      ),
    );
  }
}
