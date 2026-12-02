import 'dart:async';

import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller_builder.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy/plugins/database/domain/cell_listener.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/plugins/database/widgets/cell/editable_cell_builder.dart';
import 'package:appflowy/plugins/database/widgets/formula/rollup_editor_dialog.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

class EditableRollupCell extends EditableCellWidget {
  EditableRollupCell({
    super.key,
    required this.databaseController,
    required this.cellContext,
    required this.definition,
  });

  final DatabaseController databaseController;
  final CellContext cellContext;
  final RollupDefinition definition;

  @override
  GridCellState<EditableRollupCell> createState() => _EditableRollupCellState();
}

class _EditableRollupCellState extends GridCellState<EditableRollupCell> {
  CellController<RelationCellDataPB, String>? _relationController;
  VoidCallback? _relationListener;
  final Map<String, CellListener> _relatedCellListeners = {};
  Timer? _refreshTimer;
  int _requestNumber = 0;
  bool _isLoading = true;
  Object? _value;
  String? _error;

  @override
  void initState() {
    super.initState();
    _initializeRelationCell();
  }

  @override
  void didUpdateWidget(covariant EditableRollupCell oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.definition.relationFieldId !=
            widget.definition.relationFieldId ||
        oldWidget.definition.targetFieldId != widget.definition.targetFieldId ||
        oldWidget.definition.aggregation != widget.definition.aggregation ||
        oldWidget.cellContext != widget.cellContext) {
      _requestNumber++;
      _isLoading = true;
      _error = null;
      _disposeRelationCell();
      _stopRelatedCellListeners();
      _initializeRelationCell();
    }
  }

  void _initializeRelationCell() {
    final controller = makeCellController(
      widget.databaseController,
      CellContext(
        fieldId: widget.definition.relationFieldId,
        rowId: widget.cellContext.rowId,
      ),
    ) as CellController<RelationCellDataPB, String>;
    _relationController = controller;
    _relationListener = controller.addListener(
      onCellChanged: (_) => _scheduleRefresh(),
    );
    controller.getCellData();
    _scheduleRefresh();
  }

  void _scheduleRefresh() {
    _refreshTimer?.cancel();
    final requestNumber = ++_requestNumber;
    _isLoading = true;
    _error = null;
    _refreshTimer = Timer(
      const Duration(milliseconds: 80),
      () => _refresh(requestNumber),
    );
  }

  Future<void> _refresh(int requestNumber) async {
    final controller = _relationController;
    if (!mounted || controller == null || requestNumber != _requestNumber) return;
    final relationData = controller.getCellData(loadIfNotExist: false);
    if (relationData == null) return;

    final rowIds = relationData.rowIds.toSet().toList(growable: false);
    _syncRelatedCellListeners(rowIds);
    setState(() {
      _isLoading = true;
      _error = null;
    });

    try {
      final values = await RollupFieldService.loadRelatedValues(
        databaseController: widget.databaseController,
        relationFieldId: widget.definition.relationFieldId,
        targetFieldId: widget.definition.targetFieldId,
        relatedRowIds: rowIds,
      );
      final value = RollupFieldService.aggregate(
        aggregation: widget.definition.aggregation,
        values: values,
        totalRelatedRows: rowIds.length,
      );
      if (!mounted || requestNumber != _requestNumber) return;
      setState(() {
        _value = value;
        _isLoading = false;
      });
    } catch (error) {
      if (!mounted || requestNumber != _requestNumber) return;
      setState(() {
        _error = error.toString();
        _isLoading = false;
      });
    }
  }

  void _syncRelatedCellListeners(List<String> rowIds) {
    final targetFieldId = widget.definition.targetFieldId;
    final expectedKeys = rowIds.map((rowId) => '$rowId:$targetFieldId').toSet();
    final removedKeys = _relatedCellListeners.keys
        .where((key) => !expectedKeys.contains(key))
        .toList(growable: false);
    for (final key in removedKeys) {
      final listener = _relatedCellListeners.remove(key);
      if (listener != null) unawaited(listener.stop());
    }

    for (final rowId in rowIds) {
      final key = '$rowId:$targetFieldId';
      if (_relatedCellListeners.containsKey(key)) continue;
      final listener = CellListener(rowId: rowId, fieldId: targetFieldId)
        ..start(onCellChanged: (_) => _scheduleRefresh());
      _relatedCellListeners[key] = listener;
    }
  }

  Future<void> _editRollup() async {
    final field = widget.databaseController.fieldController
        .getField(widget.cellContext.fieldId);
    if (field == null) return;
    final draft = await showRollupEditorDialog(
      context: context,
      databaseController: widget.databaseController,
      initialName: field.name,
      initialFieldId: field.id,
      initialDefinition: widget.definition,
    );
    if (draft == null || !mounted) return;

    final updateName = await FieldBackendService(
      viewId: widget.databaseController.viewId,
      fieldId: field.id,
    ).updateField(name: draft.name);
    if (updateName.isFailure) {
      _showMessage('databaseRollup.nameSaveFailed'.tr());
      return;
    }

    final result = await RollupFieldService.save(
      databaseController: widget.databaseController,
      fieldId: field.id,
      definition: draft.definition,
    );
    if (result.isFailure && mounted) {
      _showMessage('databaseRollup.definitionSaveFailed'.tr());
    }
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  void _stopRelatedCellListeners() {
    for (final listener in _relatedCellListeners.values) {
      unawaited(listener.stop());
    }
    _relatedCellListeners.clear();
  }

  void _disposeRelationCell() {
    final controller = _relationController;
    if (controller == null) return;
    final listener = _relationListener;
    if (listener != null) controller.removeListener(onCellChanged: listener);
    unawaited(controller.dispose());
    _relationController = null;
    _relationListener = null;
  }

  @override
  Widget build(BuildContext context) {
    final hasError = _error != null;
    final text = _isLoading
        ? '…'
        : hasError
            ? 'databaseRollup.errorLabel'.tr()
            : FormulaExpressionEvaluator.displayValue(_value);
    return Tooltip(
      message: _error ?? 'databaseRollup.editTooltip'.tr(),
      child: InkWell(
        onTap: _editRollup,
        child: SizedBox(
          width: double.infinity,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
            child: Align(
              alignment: AlignmentDirectional.centerStart,
              child: Text(
                text,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      color:
                          hasError ? Theme.of(context).colorScheme.error : null,
                    ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  @override
  String? onCopy() => _isLoading ? null : _error ?? FormulaExpressionEvaluator.displayValue(_value);

  @override
  void onRequestFocus() {}

  @override
  void dispose() {
    _refreshTimer?.cancel();
    _requestNumber++;
    _disposeRelationCell();
    _stopRelatedCellListeners();
    super.dispose();
  }
}
