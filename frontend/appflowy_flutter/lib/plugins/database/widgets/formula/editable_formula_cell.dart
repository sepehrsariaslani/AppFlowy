import 'dart:async';

import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller_builder.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/formula/formula_dependency_plan.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/formula/formula_field_service.dart';
import 'package:appflowy/plugins/database/application/formula/related_data_watch.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/plugins/database/widgets/cell/editable_cell_builder.dart';
import 'package:appflowy/plugins/database/widgets/formula/formula_editor_dialog.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter/material.dart';
import 'package:flutter/gestures.dart';
import 'package:url_launcher/url_launcher.dart';

class EditableFormulaCell extends EditableCellWidget {
  EditableFormulaCell({
    super.key,
    required this.databaseController,
    required this.cellContext,
    required this.expression,
    this.previewOnly = false,
  });

  final DatabaseController databaseController;
  final CellContext cellContext;
  final String expression;
  final bool previewOnly;

  @override
  GridCellState<EditableFormulaCell> createState() =>
      _EditableFormulaCellState();
}

class _EditableFormulaCellState extends GridCellState<EditableFormulaCell> {
  FormulaDependencyPlan? _plan;
  String? _dependencyError;
  String? _schemaSignature;
  final Map<String, CellController<dynamic, dynamic>> _controllers = {};
  final Map<String, VoidCallback> _listeners = {};
  final Map<String, Object?> _values = {};
  final Map<String, List<FormulaPageReference>> _relatedPages = {};
  final Map<String, String> _relatedErrors = {};
  final Set<String> _loadingRelatedPages = {};
  final Map<String, int> _relatedRequests = {};
  final Map<String, Timer> _relatedRefreshTimers = {};
  final Map<String, RelatedDataWatch> _relationWatches = {};
  Timer? _timeRefreshTimer;
  int _relatedRequestSequence = 0;

  Map<String, Set<String>> get _relatedPropertyReferences =>
      _plan?.relatedReferences ?? const {};

  @override
  void initState() {
    super.initState();
    _subscribe(widget.databaseController);
    _listenToDependencies();
  }

  @override
  void didUpdateWidget(covariant EditableFormulaCell oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.databaseController != widget.databaseController) {
      _unsubscribe(oldWidget.databaseController);
      _subscribe(widget.databaseController);
    }
    if (oldWidget.databaseController != widget.databaseController ||
        oldWidget.expression != widget.expression ||
        oldWidget.previewOnly != widget.previewOnly ||
        oldWidget.cellContext != widget.cellContext) {
      _disposeDependencies();
      _listenToDependencies();
    }
  }

  void _subscribe(DatabaseController controller) {
    controller.computedFieldsRevision.addListener(_refreshDependencies);
    controller.fieldController.addListener(onReceiveFields: _onFields);
  }

  void _unsubscribe(DatabaseController controller) {
    controller.computedFieldsRevision.removeListener(_refreshDependencies);
    controller.fieldController.removeListener(onFieldsListener: _onFields);
  }

  String _fieldSignature(List<FieldInfo> fields) => fields
      .map((field) =>
          '${field.id}:${field.fieldType.value}:${field.field.typeOptionData.join(",")}')
      .join('|');

  void _onFields(List<FieldInfo> fields) {
    final signature = _fieldSignature(fields);
    if (signature == _schemaSignature) return;
    _refreshDependencies();
  }

  void _refreshDependencies() {
    if (!mounted) return;
    _disposeDependencies();
    _listenToDependencies();
    setState(() {});
  }

  void _listenToDependencies() {
    _schemaSignature = _fieldSignature(
      widget.databaseController.fieldController.fieldInfos,
    );
    try {
      final expression = widget.previewOnly
          ? widget.expression
          : widget.databaseController
              .formulaForField(widget.cellContext.fieldId);
      if (expression == null) {
        throw FormatException(
            'databaseFormulaGraph.relatedMetadataInvalid'.tr());
      }
      _plan = FormulaDependencyPlan.forController(
        controller: widget.databaseController,
        rootId: widget.cellContext.fieldId,
        expression: expression,
      );
    } catch (error) {
      _dependencyError = error is FormatException
          ? error.message.toString()
          : error.toString();
      return;
    }
    final plan = _plan!;
    final relatedReferences = _relatedPropertyReferences;
    if (plan.timeDependent) {
      _timeRefreshTimer = Timer.periodic(const Duration(minutes: 1), (_) {
        if (mounted) setState(() {});
      });
    }
    for (final fieldId in plan.leafIds) {
      final fieldInfo =
          widget.databaseController.fieldController.getField(fieldId);
      if (fieldInfo == null) continue;
      if (relatedReferences.containsKey(fieldId)) {
        _scheduleRelatedRefresh(fieldId);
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

  void _scheduleRelatedRefresh(String relationFieldId) {
    _relatedRefreshTimers.remove(relationFieldId)?.cancel();
    final request = ++_relatedRequestSequence;
    _relatedRequests[relationFieldId] = request;
    _loadingRelatedPages.add(relationFieldId);
    _relatedPages.remove(relationFieldId);
    _relatedErrors.remove(relationFieldId);
    if (mounted) setState(() {});
    _relatedRefreshTimers[relationFieldId] = Timer(
      const Duration(milliseconds: 80),
      () => _refreshRelatedPages(relationFieldId, request),
    );
  }

  Future<void> _refreshRelatedPages(String relationFieldId, int request) async {
    if (!mounted || _relatedRequests[relationFieldId] != request) return;
    _relationWatches.remove(relationFieldId)?.dispose();
    final watch = RelatedDataWatch(() {
      if (mounted) _scheduleRelatedRefresh(relationFieldId);
    });
    _relationWatches[relationFieldId] = watch;
    try {
      watch.watchView(widget.databaseController.viewId);
      watch.watchFieldsAndCells({relationFieldId}, [widget.cellContext.rowId]);
      final rowIds = await RollupFieldService.readRelationIds(
        databaseController: widget.databaseController,
        relationFieldId: relationFieldId,
        rowId: widget.cellContext.rowId,
      );
      if (!mounted ||
          _relatedRequests[relationFieldId] != request ||
          !watch.canPublish) return;
      final pagesById = await RollupFieldService.loadRelatedPages(
        databaseController: widget.databaseController,
        relationFieldId: relationFieldId,
        targetFieldIds: _relatedPropertyReferences[relationFieldId] ?? const {},
        relatedRowIds: rowIds,
        rollups: _plan!.rollups.values.where(
          (rollup) => rollup.relationFieldId == relationFieldId,
        ),
        watch: watch,
        verifySource: () => RollupFieldService.requireCurrentRelationIds(
          databaseController: widget.databaseController,
          relationFieldId: relationFieldId,
          rowId: widget.cellContext.rowId,
          expected: rowIds,
        ),
      );
      if (!mounted ||
          _relatedRequests[relationFieldId] != request ||
          !watch.canPublish) return;
      final pages = RollupFieldService.resolveRelatedPages(
        rowIds,
        pagesById,
      );
      setState(() {
        _values[relationFieldId] = rowIds;
        _relatedPages[relationFieldId] = pages;
        _loadingRelatedPages.remove(relationFieldId);
      });
    } catch (error) {
      if (!mounted || _relatedRequests[relationFieldId] != request) return;
      setState(() {
        _relatedErrors[relationFieldId] = error is FormatException
            ? error.message.toString()
            : 'databaseFormulaGraph.relatedReadFailed'.tr();
        _loadingRelatedPages.remove(relationFieldId);
      });
    } finally {
      watch.armRevalidation();
    }
  }

  Object? _valueFor(FieldType fieldType, Object? data) {
    if (data == null) return null;
    try {
      return switch (fieldType) {
        FieldType.Number => RollupFieldService.parseNumberValue(data),
        FieldType.RichText ||
        FieldType.URL ||
        FieldType.Summary ||
        FieldType.Translate =>
          data is String ? data : data.toString(),
        FieldType.Checkbox => (data as CheckboxCellDataPB).isChecked,
        FieldType.SingleSelect => _selectedOptions(data, single: true),
        FieldType.MultiSelect => _selectedOptions(data),
        FieldType.DateTime =>
          RollupFieldService.parseDateValue(data as DateCellDataPB),
        FieldType.CreatedTime ||
        FieldType.LastEditedTime =>
          RollupFieldService.parseTimestampValue(data as TimestampCellDataPB),
        FieldType.Time => (data as TimeCellDataPB).time.toInt(),
        FieldType.Checklist => (data as ChecklistCellDataPB).percentage,
        FieldType.Relation =>
          (data as RelationCellDataPB).rowIds.toList(growable: false),
        FieldType.Media => (data as MediaCellDataPB).files.length,
        _ => data.toString(),
      };
    } on FormatException catch (error) {
      return _FormulaError(error.message.toString());
    } catch (_) {
      return _FormulaError('databaseFormulaGraph.invalidComputedValue'.tr());
    }
  }

  Object? _selectedOptions(Object data, {bool single = false}) {
    final options = (data as SelectOptionCellDataPB)
        .selectOptions
        .map((option) => option.name)
        .toList(growable: false);
    return single ? (options.isEmpty ? '' : options.first) : options;
  }

  void _disposeDependencies() {
    _timeRefreshTimer?.cancel();
    _timeRefreshTimer = null;
    for (final timer in _relatedRefreshTimers.values) {
      timer.cancel();
    }
    _relatedRefreshTimers.clear();
    for (final watch in _relationWatches.values) {
      watch.dispose();
    }
    _relationWatches.clear();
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
    _plan = null;
    _dependencyError = null;
  }

  Object? get _result {
    try {
      if (_dependencyError != null) {
        throw FormatException(_dependencyError!);
      }
      final plan = _plan;
      if (plan == null) return const _FormulaLoading();
      final errors = _values.values.whereType<_FormulaError>().toList();
      if (errors.isNotEmpty) throw FormatException(errors.first.message);
      if (_relatedErrors.isNotEmpty) {
        throw FormatException(_relatedErrors.values.first);
      }
      if (_loadingRelatedPages.isNotEmpty) return const _FormulaLoading();
      return plan.evaluate(
        rowId: widget.cellContext.rowId,
        values: _values,
        relatedPages: _relatedPages,
      );
    } on FormatException catch (error) {
      return _FormulaError(error.message.toString());
    } catch (error) {
      return _FormulaError(error.toString());
    }
  }

  Future<void> _editFormula() async {
    if (widget.previewOnly) return;
    final viewId = widget.databaseController.viewId;
    if (!await canWriteView(viewId) ||
        !mounted ||
        widget.databaseController.viewId != viewId) return;
    final field = widget.databaseController.fieldController
        .getField(widget.cellContext.fieldId);
    if (field == null) return;
    final draft = await showFormulaEditorDialog(
      context: context,
      databaseController: widget.databaseController,
      initialName: field.name,
      initialExpression: widget.expression,
      initialFieldId: field.id,
      onSave: (draft) async {
        if (!await canWriteView(viewId) ||
            !mounted ||
            widget.databaseController.viewId != viewId) {
          return 'databaseFormulaGraph.writeAccessDenied'.tr();
        }
        if (widget.databaseController.formulaForField(field.id) !=
            widget.expression) {
          return 'databaseFormulaGraph.relatedSchemaChanged'.tr();
        }
        final result = await FormulaFieldService.save(
          databaseController: widget.databaseController,
          fieldId: field.id,
          expression: draft.expression,
        );
        if (!result.isFailure) return null;
        final message = result.getFailure().msg;
        return message.trim().isEmpty
            ? 'notionParity.saveFailed'.tr()
            : message;
      },
      rowPreviewBuilder: (expression) => EditableFormulaCell(
        databaseController: widget.databaseController,
        cellContext: widget.cellContext,
        expression: expression,
        previewOnly: true,
      ),
    );
    if (draft == null || !mounted || widget.databaseController.viewId != viewId)
      return;
    if (draft.name == field.name) return;
    if (!await canWriteView(viewId) ||
        !mounted ||
        widget.databaseController.viewId != viewId ||
        widget.databaseController.fieldController.getField(field.id)?.name !=
            field.name) {
      _showMessage('databaseFormulaGraph.renameAfterSaveFailed'.tr());
      return;
    }

    final updateName = await FieldBackendService(
      viewId: widget.databaseController.viewId,
      fieldId: field.id,
    ).updateField(name: draft.name);
    if (updateName.isFailure) {
      _showMessage('databaseFormulaGraph.renameAfterSaveFailed'.tr());
    }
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
            ? 'databaseFormulaGraph.errorLabel'.tr()
            : FormulaExpressionEvaluator.displayValue(result);
    final content = Padding(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
      child: Align(
        alignment: AlignmentDirectional.centerStart,
        child: result is FormulaRichText
            ? _FormulaRichTextCell(value: result)
            : Text(
                text,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      color:
                          hasError ? Theme.of(context).colorScheme.error : null,
                    ),
              ),
      ),
    );
    if (widget.previewOnly) {
      final type = switch (result) {
        _FormulaLoading() => 'در حال خواندن',
        _FormulaError() => 'databaseFormulaGraph.errorLabel'.tr(),
        bool() => 'Boolean',
        num() => 'Number',
        DateTime() || FormulaDateRangeValue() => 'Date',
        FormulaPageReference() => 'Page',
        Iterable() => 'List',
        null => 'Empty',
        _ => 'Text',
      };
      return Row(children: [
        Expanded(
            child: hasError
                ? Padding(
                    padding: const EdgeInsets.all(8),
                    child: Text(result.message,
                        style: TextStyle(
                            color: Theme.of(context).colorScheme.error)))
                : AbsorbPointer(child: content)),
        Padding(
            padding: const EdgeInsetsDirectional.only(end: 8),
            child: Text(type, style: Theme.of(context).textTheme.bodySmall)),
      ]);
    }
    return Tooltip(
      message:
          hasError ? result.message : 'databaseFormulaGraph.editFormula'.tr(),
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
    _unsubscribe(widget.databaseController);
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

/// A link is opened only after an explicit tap; unsafe schemes are not active.
class _FormulaRichTextCell extends StatefulWidget {
  const _FormulaRichTextCell({required this.value});

  final FormulaRichText value;

  @override
  State<_FormulaRichTextCell> createState() => _FormulaRichTextCellState();
}

class _FormulaRichTextCellState extends State<_FormulaRichTextCell> {
  final Map<int, TapGestureRecognizer> _recognizers = {};

  Uri? _safeUri(String? url) {
    final uri = url == null ? null : Uri.tryParse(url);
    if (uri == null) return null;
    if (uri.scheme == 'https' || uri.scheme == 'http') {
      return uri.host.isNotEmpty ? uri : null;
    }
    if (uri.scheme == 'mailto' || uri.scheme == 'tel') {
      return uri.path.isNotEmpty ? uri : null;
    }
    return null;
  }

  void _syncRecognizers() {
    for (final recognizer in _recognizers.values) {
      recognizer.dispose();
    }
    _recognizers.clear();
    for (var index = 0; index < widget.value.runs.length; index++) {
      final uri = _safeUri(widget.value.runs[index].url);
      if (uri == null) continue;
      _recognizers[index] = TapGestureRecognizer()
        ..onTap = () async {
          try {
            if (await launchUrl(uri, mode: LaunchMode.externalApplication))
              return;
          } catch (_) {
            // A link may be unsupported on this platform.
          }
          if (!mounted) return;
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('باز کردن لینک ممکن نبود.')),
          );
        };
    }
  }

  @override
  void initState() {
    super.initState();
    _syncRecognizers();
  }

  @override
  void didUpdateWidget(covariant _FormulaRichTextCell oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.value != widget.value) _syncRecognizers();
  }

  @override
  void dispose() {
    for (final recognizer in _recognizers.values) {
      recognizer.dispose();
    }
    super.dispose();
  }

  Color? _color(String name, bool dark) {
    const light = {
      'gray': Color(0xFF787774),
      'brown': Color(0xFF976D57),
      'orange': Color(0xFFCC782F),
      'yellow': Color(0xFFC29343),
      'green': Color(0xFF448361),
      'blue': Color(0xFF337EA9),
      'purple': Color(0xFF9065B0),
      'pink': Color(0xFFC14C8A),
      'red': Color(0xFFD44C47),
    };
    const darkColors = {
      'gray': Color(0xFF9B9A97),
      'brown': Color(0xFFBA856F),
      'orange': Color(0xFFC77D48),
      'yellow': Color(0xFFCAA558),
      'green': Color(0xFF62A884),
      'blue': Color(0xFF5E9ED1),
      'purple': Color(0xFFAA86D0),
      'pink': Color(0xFFD77FA8),
      'red': Color(0xFFE16F6B),
    };
    return (dark ? darkColors : light)[name];
  }

  TextSpan _span(BuildContext context, FormulaTextRun run, int index) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    Color? foreground;
    Color? background;
    for (final style in run.styles) {
      if (style.endsWith('_background')) {
        background = _color(style.substring(0, style.length - 11), dark)
            ?.withOpacity(dark ? .28 : .18);
      } else {
        foreground = _color(style, dark) ?? foreground;
      }
    }
    final link = _recognizers[index];
    final decorations = <TextDecoration>[
      if (run.styles.contains('u') || link != null) TextDecoration.underline,
      if (run.styles.contains('s')) TextDecoration.lineThrough,
    ];
    return TextSpan(
      text: run.text,
      recognizer: link,
      style: TextStyle(
        color: foreground ?? (link == null ? null : theme.colorScheme.primary),
        backgroundColor: background,
        fontWeight: run.styles.contains('b') ? FontWeight.bold : null,
        fontStyle: run.styles.contains('i') ? FontStyle.italic : null,
        fontFamily: run.styles.contains('c') ? 'RobotoMono' : null,
        decoration:
            decorations.isEmpty ? null : TextDecoration.combine(decorations),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Text.rich(
        TextSpan(children: [
          for (var index = 0; index < widget.value.runs.length; index++)
            _span(context, widget.value.runs[index], index),
        ]),
        style: Theme.of(context).textTheme.bodyMedium,
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
      );
}
