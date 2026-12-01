import 'dart:async';

import 'package:appflowy/plugins/database/domain/bulk_cell_service.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_bulk_editor.dart';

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

  void clearSelection() {
    if (_selectedRowIds.isEmpty) return;
    _selectedRowIds.clear();
    notifyListeners();
  }

  void toggle(String rowId) {
    if (!_isSelecting) return;
    if (!_selectedRowIds.add(rowId)) _selectedRowIds.remove(rowId);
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
  });

  final GridRowSelectionController controller;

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
      final fields = await BulkCellService.editableFields(viewId);
      if (!stillValid()) return;
      if (fields.isEmpty) {
        _message('ویژگی قابل ویرایش گروهی یافت نشد.', 'No supported editable properties.');
        return;
      }
      final draft = await showDialog<GridBulkEditDraft>(context: context,
        builder: (_) => GridBulkEditor(fields: fields, rowCount: selected.length));
      if (draft == null || !stillValid()) return;
      final result = await BulkCellService.apply(viewId: viewId, field: draft.field,
        rowIds: selected, value: draft.value, stillValid: stillValid);
      if (!mounted) return;
      final updated = result.updatedRowIds.toSet().intersection(selected);
      final failed = selected.difference(updated);
      _message('${updated.length} ردیف تغییر کرد؛ ${failed.length} ردیف تأیید نشد.',
        '${updated.length} rows updated; ${failed.length} rows not confirmed.');
    } catch (_) {
      if (mounted) _message('ویرایش گروهی تأیید نشد؛ دسترسی، انتخاب و داده‌ها را بررسی کنید.',
        'Bulk edit was not confirmed. Check access, selection and data.');
    } finally {
      if (mounted) setState(() => _editing = false);
    }
  }

  void _message(String fa, String en) {
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(
      SnackBar(content: Text(bulkText(context, fa, en))),
    );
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
  Widget build(BuildContext context) {
    final controller =
        GridRowSelectionScope.maybeOf(context) ?? widget.controller;
    final editable =
        context.watch<PageAccessLevelBloc?>()?.state.isEditable ?? false;
    final isSelecting = controller.isSelecting;
    final selectedCount = controller.selectedRowIds.length;

    if (!isSelecting) {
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
          IconButton(
            tooltip: 'grid.row.clearSelection'.tr(),
            onPressed: _busy ? null : controller.clearSelection,
            icon: const Icon(Icons.deselect),
          ),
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
