import 'dart:async';

import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/formula/related_data_watch.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/plugins/database/widgets/cell/editable_cell_builder.dart';
import 'package:appflowy/plugins/database/widgets/formula/rollup_editor_dialog.dart';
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
  RelatedDataWatch? _watch;
  Timer? _refreshTimer;
  int _requestNumber = 0;
  bool _isLoading = true;
  Object? _value;
  String? _error;

  @override
  void initState() {
    super.initState();
    _subscribe();
  }

  void _subscribe() {
    widget.databaseController.fieldController
        .addListener(onReceiveFields: _onFields);
    widget.databaseController.computedFieldsRevision
        .addListener(_scheduleRefresh);
    _scheduleRefresh();
  }

  void _unsubscribe(DatabaseController controller) {
    controller.fieldController.removeListener(onFieldsListener: _onFields);
    controller.computedFieldsRevision.removeListener(_scheduleRefresh);
    _watch?.dispose();
    _watch = null;
  }

  void _onFields(List<FieldInfo> _) => _scheduleRefresh();

  @override
  void didUpdateWidget(covariant EditableRollupCell oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.databaseController != widget.databaseController ||
        oldWidget.definition.relationFieldId !=
            widget.definition.relationFieldId ||
        oldWidget.definition.targetFieldId != widget.definition.targetFieldId ||
        oldWidget.definition.aggregation != widget.definition.aggregation ||
        oldWidget.cellContext != widget.cellContext) {
      _unsubscribe(oldWidget.databaseController);
      _subscribe();
    }
  }

  void _scheduleRefresh() {
    if (!mounted) return;
    _refreshTimer?.cancel();
    final requestNumber = ++_requestNumber;
    setState(() {
      _isLoading = true;
      _error = null;
      _value = null;
    });
    _refreshTimer = Timer(
      const Duration(milliseconds: 80),
      () => _refresh(requestNumber),
    );
  }

  Future<void> _refresh(int requestNumber) async {
    if (!mounted || requestNumber != _requestNumber) return;
    _watch?.dispose();
    final watch = RelatedDataWatch(_scheduleRefresh);
    _watch = watch;
    try {
      final definition =
          widget.databaseController.rollupForField(widget.cellContext.fieldId);
      if (definition == null) {
        throw FormatException(
            'databaseFormulaGraph.relatedMetadataInvalid'.tr(),);
      }
      watch.watchView(widget.databaseController.viewId);
      watch.watchFieldsAndCells(
        {definition.relationFieldId},
        [widget.cellContext.rowId],
      );
      final rowIds = await RollupFieldService.readRelationIds(
        databaseController: widget.databaseController,
        relationFieldId: definition.relationFieldId,
        rowId: widget.cellContext.rowId,
      );
      if (!mounted || requestNumber != _requestNumber || !watch.canPublish) {
        return;
      }
      final values = await RollupFieldService.loadRelatedValues(
        databaseController: widget.databaseController,
        relationFieldId: definition.relationFieldId,
        targetFieldId: definition.targetFieldId,
        relatedRowIds: rowIds,
        aggregation: definition.aggregation,
        watch: watch,
        verifySource: () => RollupFieldService.requireCurrentRelationIds(
          databaseController: widget.databaseController,
          relationFieldId: definition.relationFieldId,
          rowId: widget.cellContext.rowId,
          expected: rowIds,
        ),
      );
      final value = RollupFieldService.aggregate(
        aggregation: definition.aggregation,
        values: values,
        totalRelatedRows: rowIds.length,
      );
      if (!mounted || requestNumber != _requestNumber || !watch.canPublish) {
        return;
      }
      setState(() {
        _value = value;
        _isLoading = false;
      });
    } catch (error) {
      if (!mounted || requestNumber != _requestNumber) return;
      setState(() {
        _error = error is FormatException
            ? error.message.toString()
            : 'databaseFormulaGraph.relatedReadFailed'.tr();
        _isLoading = false;
      });
    } finally {
      watch.armRevalidation();
    }
  }

  Future<void> _editRollup() async {
    final viewId = widget.databaseController.viewId;
    if (!await canWriteView(viewId) ||
        !mounted ||
        widget.databaseController.viewId != viewId) {
      return;
    }
    final field = widget.databaseController.fieldController
        .getField(widget.cellContext.fieldId);
    if (field == null) return;
    final initialDefinition =
        widget.databaseController.rollupForField(widget.cellContext.fieldId) ??
            widget.definition;
    final draft = await showRollupEditorDialog(
      context: context,
      databaseController: widget.databaseController,
      initialName: field.name,
      initialFieldId: field.id,
      initialDefinition: initialDefinition,
      onSave: (draft) async {
        if (!await canWriteView(viewId) ||
            !mounted ||
            widget.databaseController.viewId != viewId) {
          return 'databaseFormulaGraph.writeAccessDenied'.tr();
        }
        final current = widget.databaseController.rollupForField(field.id);
        if (current == null ||
            current.relationFieldId != initialDefinition.relationFieldId ||
            current.targetFieldId != initialDefinition.targetFieldId ||
            current.aggregation != initialDefinition.aggregation) {
          return 'databaseFormulaGraph.relatedSchemaChanged'.tr();
        }
        final result = await RollupFieldService.save(
          databaseController: widget.databaseController,
          fieldId: field.id,
          definition: draft.definition,
        );
        if (!result.isFailure) return null;
        final message = result.getFailure().msg;
        return message.trim().isEmpty
            ? 'notionParity.saveFailed'.tr()
            : message;
      },
    );
    if (draft == null || !mounted) return;
    if (widget.databaseController.viewId != viewId) return;
    if (draft.name == field.name) return;
    if (!await canWriteView(viewId) ||
        !mounted ||
        widget.databaseController.viewId != viewId) {
      _showMessage('databaseFormulaGraph.renameAfterSaveFailed'.tr());
      return;
    }

    // Recheck the independent rename after the definition has been saved by
    // the dialog.
    if (draft.name != field.name) {
      if (!await canWriteView(viewId) ||
          !mounted ||
          widget.databaseController.viewId != viewId ||
          widget.databaseController.fieldController.getField(field.id)?.name !=
              field.name) {
        if (mounted) {
          _showMessage('databaseFormulaGraph.renameAfterSaveFailed'.tr());
        }
        return;
      }
      final updateName = await FieldBackendService(
        viewId: viewId,
        fieldId: field.id,
      ).updateField(name: draft.name);
      if (updateName.isFailure && mounted) {
        _showMessage('databaseFormulaGraph.renameAfterSaveFailed'.tr());
      }
    }
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final hasError = _error != null;
    final text = _isLoading
        ? '…'
        : hasError
            ? 'databaseFormulaGraph.errorLabel'.tr()
            : FormulaExpressionEvaluator.displayValue(_value);
    return Tooltip(
      message: _error ?? 'databaseFormulaGraph.editRollup'.tr(),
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
  String? onCopy() => _isLoading
      ? null
      : _error ?? FormulaExpressionEvaluator.displayValue(_value);

  @override
  void onRequestFocus() {}

  @override
  void dispose() {
    _refreshTimer?.cancel();
    _requestNumber++;
    _unsubscribe(widget.databaseController);
    super.dispose();
  }
}
