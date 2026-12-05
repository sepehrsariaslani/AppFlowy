import 'dart:async';

import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/plugins/database/domain/bulk_cell_service.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_bulk_editor.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_inline_sub_items.dart';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class GridRowSelectionController extends ChangeNotifier {
  static const double selectionLeadingWidth = 48;

  bool _isSelecting = false;
  final Set<String> _selectedRowIds = {};
  String? _anchor;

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
    _anchor = null;
    notifyListeners();
  }

  void clearSelection() {
    if (_selectedRowIds.isEmpty) return;
    _selectedRowIds.clear();
    notifyListeners();
  }

  void toggle(String rowId, {List<String>? orderedRows, bool extend = false}) {
    if (rowId.isEmpty) return;
    _isSelecting = true;
    final from = orderedRows?.indexOf(_anchor ?? '') ?? -1;
    final to = orderedRows?.indexOf(rowId) ?? -1;
    if (extend && from >= 0 && to >= 0) {
      final first = from < to ? from : to;
      final last = from < to ? to : from;
      _selectedRowIds.addAll(orderedRows!.getRange(first, last + 1));
    } else {
      if (!_selectedRowIds.add(rowId)) _selectedRowIds.remove(rowId);
      _anchor = rowId;
    }
    if (_selectedRowIds.isEmpty) {
      _isSelecting = false;
      _anchor = null;
    }
    notifyListeners();
  }

  void toggleAll(Iterable<String> rowIds) {
    final ids = rowIds.where((id) => id.isNotEmpty).toSet();
    if (ids.isEmpty) return;
    if (BulkCellValues.sameSelection(ids, _selectedRowIds)) {
      finish();
      return;
    }
    _isSelecting = true;
    selectRows(ids);
  }

  void selectRows(Iterable<String> rowIds) {
    if (!_isSelecting) return;
    final next = rowIds.where((id) => id.isNotEmpty).toSet();
    if (BulkCellValues.sameSelection(next, _selectedRowIds)) return;
    _selectedRowIds
      ..clear()
      ..addAll(next);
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
    removeDeletedRows(rowIds);
  }

  void removeDeletedRows(Iterable<String> rowIds) {
    final deletedRowIds = rowIds.toSet();
    if (deletedRowIds.isEmpty) return;
    final selectedCount = _selectedRowIds.length;
    final anchorDeleted =
        _anchor != null && deletedRowIds.contains(_anchor);
    _selectedRowIds.removeAll(deletedRowIds);
    if (anchorDeleted) _anchor = null;
    if (_selectedRowIds.isEmpty && (selectedCount > 0 || anchorDeleted)) {
      _isSelecting = false;
      _anchor = null;
    }
    if (_selectedRowIds.length == selectedCount && !anchorDeleted) return;
    notifyListeners();
  }
}

class GridRowSelectionScope extends InheritedNotifier<GridRowSelectionController> {
  const GridRowSelectionScope({
    super.key,
    required GridRowSelectionController controller,
    required super.child,
  }) : super(notifier: controller);

  static GridRowSelectionController? maybeOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<GridRowSelectionScope>()
          ?.notifier;
}

class GridRowSelectionToolbar extends StatefulWidget {
  const GridRowSelectionToolbar({
    super.key,
    required this.controller,
    this.showStartButton = true,
  });

  final GridRowSelectionController controller;
  final bool showStartButton;

  @override
  State<GridRowSelectionToolbar> createState() =>
      _GridRowSelectionToolbarState();
}

class _GridRowSelectionToolbarState extends State<GridRowSelectionToolbar> {
  bool _deleting = false;
  bool _editing = false;
  bool get _busy => _deleting || _editing;

  Future<void> _editSelected() async {
    if (_busy) return;
    final controller = widget.controller;
    final selected = controller.selectedRowIds;
    if (selected.isEmpty || selected.length > BulkCellValues.maxRows) return;
    final bloc = context.read<GridBloc>();
    final viewId = bloc.viewId;
    bool stillValid() => mounted && !bloc.isClosed && bloc.viewId == viewId &&
        identical(controller, widget.controller) &&
        BulkCellValues.sameSelection(selected, controller.selectedRowIds);
    setState(() => _editing = true);
    try {
      await showDatabaseBulkEdit(context: context, viewId: viewId,
        selected: selected, stillValid: stillValid);
    } finally {
      if (mounted) setState(() => _editing = false);
    }
  }

  Future<bool> _canDelete() async {
    try {
      final viewId = context.read<GridBloc>().viewId;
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
      final viewId = context.read<GridBloc>().viewId;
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
    if (_deleting || confirmedRowIds.isEmpty) return;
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
        GridRowSelectionScope.maybeOf(context) ?? widget.controller;
    final editable =
        context.watch<PageAccessLevelBloc?>()?.state.isEditable ?? false;
    final isSelecting = controller.isSelecting;
    final selectedCount = controller.selectedRowIds.length;
    final rows = context.watch<GridBloc>().state.rowInfos.map((row) => row.rowId);
    final subItemScope = InlineSubItemsScope.watch(context);
    final availableIds = (subItemScope?.notifier
            ?.project(rows, flat: subItemScope?.isFlat == true)
            .map((entry) => entry.id) ??
        rows).toSet();

    if (!isSelecting) {
      if (!widget.showStartButton) return const SizedBox.shrink();
      return Align(
        alignment: AlignmentDirectional.centerStart,
        child: TextButton.icon(
          onPressed: editable ? controller.start : null,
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
              .tr(args: [selectedCount.toString()])),
          if (availableIds.isNotEmpty)
            TextButton(
              onPressed: _busy || !editable || BulkCellValues.sameSelection(
                availableIds, controller.selectedRowIds) ? null :
                  () => controller.selectRows(availableIds),
              child: Text(bulkText(context, 'انتخاب همه', 'Select all')),
            ),
          IconButton(
            tooltip: 'grid.row.clearSelection'.tr(),
            onPressed: _busy ? null : controller.clearSelection,
            icon: const Icon(Icons.deselect),
          ),
          if (selectedCount > BulkCellValues.maxRows)
            Text(bulkText(context, 'سقف ویرایش گروهی: ۱۰۰۰ ردیف', 'Bulk edit limit: 1,000 rows')),
          TextButton.icon(
            onPressed: _busy || !editable || selectedCount == 0 ||
                selectedCount > BulkCellValues.maxRows ? null : _editSelected,
            icon: _editing ? const SizedBox.square(dimension: 16,
              child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.edit_outlined, size: 18),
            label: Text(bulkText(context, 'ویرایش گروهی', 'Bulk edit')),
          ),
          IconButton(
            tooltip: 'grid.row.delete'.tr(),
            onPressed: _busy || !editable || selectedCount == 0 ? null : _confirmDelete,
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
