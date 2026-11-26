import 'dart:async';

import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller_builder.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/formula_field_service.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy/plugins/database/domain/cell_listener.dart';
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
  final Map<String, List<FormulaPageReference>> _relatedPages = {};
  final Map<String, String> _relatedErrors = {};
  final Set<String> _loadingRelatedPages = {};
  final Map<String, int> _relatedRequests = {};
  final Map<String, Timer> _relatedRefreshTimers = {};
  final Map<String, CellListener> _relatedCellListeners = {};
  Timer? _timeRefreshTimer;
  int _relatedRequestSequence = 0;

  Map<String, Set<String>> get _relatedPropertyReferences =>
      _evaluator.relatedPropertyReferencesByRelation(widget.expression);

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
    final relatedReferences = _relatedPropertyReferences;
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
          if (relatedReferences.containsKey(fieldId)) {
            _scheduleRelatedRefresh(fieldId);
          }
          if (mounted) setState(() {});
        },
      );
      if (listener != null) _listeners[fieldId] = listener;
      controller.getCellData();
      if (relatedReferences.containsKey(fieldId)) {
        _scheduleRelatedRefresh(fieldId);
      }
    }
  }

  void _scheduleRelatedRefresh(String relationFieldId) {
    _relatedRefreshTimers.remove(relationFieldId)?.cancel();
    _relatedRefreshTimers[relationFieldId] = Timer(
      const Duration(milliseconds: 80),
      () => _refreshRelatedPages(relationFieldId),
    );
  }

  Future<void> _refreshRelatedPages(String relationFieldId) async {
    if (!mounted) return;
    final rawRowIds = _values[relationFieldId];
    final rowIds = rawRowIds is Iterable
        ? rawRowIds.map((id) => '$id').toList(growable: false)
        : const <String>[];
    _syncRelatedCellListeners();
    final request = ++_relatedRequestSequence;
    _relatedRequests[relationFieldId] = request;
    setState(() {
      _loadingRelatedPages.add(relationFieldId);
      _relatedErrors.remove(relationFieldId);
    });

    try {
      final pagesById = await RollupFieldService.loadRelatedPages(
        databaseController: widget.databaseController,
        relationFieldId: relationFieldId,
        targetFieldIds: _relatedPropertyReferences[relationFieldId] ?? const {},
        relatedRowIds: rowIds,
      );
      if (!mounted || _relatedRequests[relationFieldId] != request) return;
      setState(() {
        _relatedPages[relationFieldId] = rowIds
            .map(
              (rowId) =>
                  pagesById[rowId] ??
                  FormulaPageReference(id: rowId, properties: const {}),
            )
            .toList(growable: false);
        _loadingRelatedPages.remove(relationFieldId);
      });
      _syncRelatedCellListeners();
    } catch (error) {
      if (!mounted || _relatedRequests[relationFieldId] != request) return;
      setState(() {
        _relatedErrors[relationFieldId] = error.toString();
        _loadingRelatedPages.remove(relationFieldId);
      });
    }
  }

  void _syncRelatedCellListeners() {
    final relatedReferences = _relatedPropertyReferences;
    final expectedKeys = <String>{};
    for (final entry in relatedReferences.entries) {
      final rawRowIds = _values[entry.key];
      if (rawRowIds is! Iterable) continue;
      final rowIds = rawRowIds.map((rowId) => '$rowId').toSet();
      for (final rowId in rawRowIds) {
        for (final targetFieldId in entry.value) {
          expectedKeys.add('$rowId:$targetFieldId');
        }
      }
      for (final page in _relatedPages[entry.key] ?? const []) {
        final primaryFieldId = page.primaryFieldId;
        if (rowIds.contains(page.id) && primaryFieldId != null) {
          expectedKeys.add('${page.id}:$primaryFieldId');
        }
      }
    }

    final removedKeys = _relatedCellListeners.keys
        .where((key) => !expectedKeys.contains(key))
        .toList(growable: false);
    for (final key in removedKeys) {
      final listener = _relatedCellListeners.remove(key);
      if (listener != null) unawaited(listener.stop());
    }

    for (final key in expectedKeys) {
      if (_relatedCellListeners.containsKey(key)) continue;
      final separator = key.lastIndexOf(':');
      final rowId = key.substring(0, separator);
      final fieldId = key.substring(separator + 1);
      final listener = CellListener(rowId: rowId, fieldId: fieldId)
        ..start(
          onCellChanged: (_) {
            for (final relationFieldId in relatedReferences.keys) {
              _scheduleRelatedRefresh(relationFieldId);
            }
          },
        );
      _relatedCellListeners[key] = listener;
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
    for (final timer in _relatedRefreshTimers.values) {
      timer.cancel();
    }
    _relatedRefreshTimers.clear();
    for (final listener in _relatedCellListeners.values) {
      unawaited(listener.stop());
    }
    _relatedCellListeners.clear();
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
    _relatedPages.clear();
    _relatedErrors.clear();
    _loadingRelatedPages.clear();
    _relatedRequests.clear();
  }

  Object? get _result {
    try {
      final errors = _values.values.whereType<_FormulaError>().toList();
      if (errors.isNotEmpty) throw FormatException(errors.first.message);
      if (_relatedErrors.isNotEmpty) {
        throw FormatException(_relatedErrors.values.first);
      }
      if (_loadingRelatedPages.isNotEmpty) return const _FormulaLoading();
      return _evaluator.evaluate(
        widget.expression,
        pageId: widget.cellContext.rowId,
        propertyValue: (fieldId) =>
            _relatedPropertyReferences.containsKey(fieldId)
                ? _relatedPages[fieldId] ?? const <FormulaPageReference>[]
                : _values[fieldId],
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
    final isLoading = result is _FormulaLoading;
    final text = isLoading
        ? '…'
        : hasError
            ? 'خطا'
            : FormulaExpressionEvaluator.displayValue(result);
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
    if (result is _FormulaLoading) return null;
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

class _FormulaLoading {
  const _FormulaLoading();
}
