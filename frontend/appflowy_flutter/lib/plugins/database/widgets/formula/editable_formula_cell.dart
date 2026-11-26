import 'dart:async';

import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller_builder.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/formula_field_service.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/plugins/database/widgets/cell/editable_cell_builder.dart';
import 'package:appflowy/plugins/database/widgets/formula/formula_editor_dialog.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter/material.dart';

class EditableFormulaCell extends EditableCellWidget {
  EditableFormulaCell({
    super.key,
    required this.databaseController,
    required this.cellContext,
    required this.expression,
  });

  final DatabaseController databaseController;
  final CellContext cellContext;
  final String expression;

  @override
  GridCellState<EditableFormulaCell> createState() =>
      _EditableFormulaCellState();
}

class _EditableFormulaCellState extends GridCellState<EditableFormulaCell> {
  final _evaluator = const FormulaExpressionEvaluator();
  final Map<String, CellController<dynamic, dynamic>> _controllers = {};
  final Map<String, VoidCallback> _listeners = {};
  final Map<String, Object?> _values = {};
  Timer? _timeRefreshTimer;

  @override
  void initState() {
    super.initState();
    _listenToDependencies();
  }

  @override
  void didUpdateWidget(covariant EditableFormulaCell oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.expression != widget.expression ||
        oldWidget.cellContext != widget.cellContext) {
      _disposeDependencies();
      _listenToDependencies();
    }
  }

  void _listenToDependencies() {
    if (_evaluator.isTimeDependent(widget.expression)) {
      _timeRefreshTimer = Timer.periodic(const Duration(minutes: 1), (_) {
        if (mounted) setState(() {});
      });
    }
    for (final fieldId in _evaluator.referencedFieldIds(widget.expression)) {
      if (fieldId == widget.cellContext.fieldId) {
        _values[fieldId] =
            const _FormulaError('فرمول نمی‌تواند به خودش وابسته باشد.');
        continue;
      }
      final fieldInfo =
          widget.databaseController.fieldController.getField(fieldId);
      if (fieldInfo == null) {
        _values[fieldId] = const _FormulaError('ویژگی ارجاع‌شده پیدا نشد.');
        continue;
      }
      if (widget.databaseController.isFormulaField(fieldId) ||
          widget.databaseController.isRollupField(fieldId)) {
        _values[fieldId] = const _FormulaError(
          'فرمول‌ها و Rollupها فعلاً نمی‌توانند ورودی فرمول دیگری باشند.',
        );
        continue;
      }

      final CellController<dynamic, dynamic> controller = makeCellController(
        widget.databaseController,
        CellContext(fieldId: fieldId, rowId: widget.cellContext.rowId),
      );
      _controllers[fieldId] = controller;
      _values[fieldId] =
          _valueFor(fieldInfo.fieldType, controller.getCellData());
      final listener = controller.addListener(
        onCellChanged: (data) {
          _values[fieldId] = _valueFor(fieldInfo.fieldType, data);
          if (mounted) setState(() {});
        },
      );
      if (listener != null) _listeners[fieldId] = listener;
      controller.getCellData();
    }
  }

  Object? _valueFor(FieldType fieldType, Object? data) {
    if (data == null) return null;
    return switch (fieldType) {
      FieldType.RichText ||
      FieldType.Number ||
      FieldType.URL ||
      FieldType.Summary ||
      FieldType.Translate =>
        data is String ? data : data.toString(),
      FieldType.Checkbox => (data as CheckboxCellDataPB).isChecked,
      FieldType.SingleSelect => _selectedOptions(data, single: true),
      FieldType.MultiSelect => _selectedOptions(data),
      FieldType.DateTime => _dateValue(data),
      FieldType.CreatedTime ||
      FieldType.LastEditedTime =>
        DateTime.tryParse((data as TimestampCellDataPB).dateTime)?.toLocal() ??
            (data.hasTimestamp()
                ? DateTime.fromMillisecondsSinceEpoch(
                    data.timestamp.toInt() * 1000,
                  )
                : null),
      FieldType.Time => (data as TimeCellDataPB).time.toInt(),
      FieldType.Checklist => (data as ChecklistCellDataPB).percentage,
      FieldType.Relation =>
        (data as RelationCellDataPB).rowIds.toList(growable: false),
      FieldType.Media => (data as MediaCellDataPB).files.length,
      _ => data.toString(),
    };
  }

  Object? _selectedOptions(Object data, {bool single = false}) {
    final options = (data as SelectOptionCellDataPB)
        .selectOptions
        .map((option) => option.name)
        .toList(growable: false);
    return single ? (options.isEmpty ? '' : options.first) : options;
  }

  Object? _dateValue(Object data) {
    final cell = data as DateCellDataPB;
    if (!cell.hasTimestamp()) return null;
    final start = DateTime.fromMillisecondsSinceEpoch(
      cell.timestamp.toInt() * 1000,
    );
    if (!cell.isRange || !cell.hasEndTimestamp()) return start;
    return FormulaDateRangeValue(
      start: start,
      end: DateTime.fromMillisecondsSinceEpoch(
        cell.endTimestamp.toInt() * 1000,
      ),
    );
  }

  void _disposeDependencies() {
    _timeRefreshTimer?.cancel();
    _timeRefreshTimer = null;
    for (final entry in _controllers.entries) {
      final listener = _listeners[entry.key];
      if (listener != null) {
        entry.value.removeListener(onCellChanged: listener);
      }
      unawaited(entry.value.dispose());
    }
    _controllers.clear();
    _listeners.clear();
    _values.clear();
  }

  Object? get _result {
    try {
      final errors = _values.values.whereType<_FormulaError>().toList();
      if (errors.isNotEmpty) throw FormatException(errors.first.message);
      return _evaluator.evaluate(
        widget.expression,
        propertyValue: (fieldId) => _values[fieldId],
      );
    } on FormatException catch (error) {
      return _FormulaError(error.message.toString());
    } catch (error) {
      return _FormulaError(error.toString());
    }
  }

  Future<void> _editFormula() async {
    final field = widget.databaseController.fieldController
        .getField(widget.cellContext.fieldId);
    if (field == null) return;
    final draft = await showFormulaEditorDialog(
      context: context,
      databaseController: widget.databaseController,
      initialName: field.name,
      initialExpression: widget.expression,
      initialFieldId: field.id,
    );
    if (draft == null || !mounted) return;

    final updateName = await FieldBackendService(
      viewId: widget.databaseController.viewId,
      fieldId: field.id,
    ).updateField(name: draft.name);
    if (updateName.isFailure) {
      _showMessage('نام ویژگی ذخیره نشد.');
      return;
    }

    final result = await FormulaFieldService.save(
      databaseController: widget.databaseController,
      fieldId: field.id,
      expression: draft.expression,
    );
    if (result.isFailure && mounted) _showMessage('فرمول ذخیره نشد.');
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final result = _result;
    final hasError = result is _FormulaError;
    final text =
        hasError ? 'خطا' : FormulaExpressionEvaluator.displayValue(result);
    final content = Padding(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
      child: Align(
        alignment: AlignmentDirectional.centerStart,
        child: Text(
          text,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                color: hasError ? Theme.of(context).colorScheme.error : null,
              ),
        ),
      ),
    );
    return Tooltip(
      message: hasError ? result.message : 'ویرایش فرمول',
      child: InkWell(
        onTap: _editFormula,
        child: SizedBox(
          width: double.infinity,
          child: content,
        ),
      ),
    );
  }

  @override
  String? onCopy() {
    final result = _result;
    return result is _FormulaError
        ? result.message
        : FormulaExpressionEvaluator.displayValue(result);
  }

  @override
  void onRequestFocus() {}

  @override
  void dispose() {
    _disposeDependencies();
    super.dispose();
  }
}

class _FormulaError {
  const _FormulaError(this.message);

  final String message;
}
