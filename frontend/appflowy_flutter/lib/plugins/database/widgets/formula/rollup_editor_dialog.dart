import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:collection/collection.dart';
import 'package:flutter/material.dart';
import 'package:easy_localization/easy_localization.dart';
import 'computed_property_dialog_theme.dart';

class RollupDraft {
  const RollupDraft({required this.name, required this.definition});

  final String name;
  final RollupDefinition definition;
}

typedef RollupEditorSaveHandler = Future<String?> Function(RollupDraft draft);

Future<RollupDraft?> showRollupEditorDialog({
  required BuildContext context,
  required DatabaseController databaseController,
  String? initialName,
  String? initialFieldId,
  RollupDefinition? initialDefinition,
  RollupEditorSaveHandler? onSave,
}) {
  return showComputedPropertyDialog<RollupDraft>(
    context: context,
    builder: (context) => _RollupEditorDialog(
      databaseController: databaseController,
      initialName: initialName,
      initialFieldId: initialFieldId,
      initialDefinition: initialDefinition,
      onSave: onSave,
    ),
  );
}

class _RollupEditorDialog extends StatefulWidget {
  const _RollupEditorDialog({
    required this.databaseController,
    this.initialName,
    this.initialFieldId,
    this.initialDefinition,
    this.onSave,
  });

  final DatabaseController databaseController;
  final String? initialName;
  final String? initialFieldId;
  final RollupDefinition? initialDefinition;
  final RollupEditorSaveHandler? onSave;

  @override
  State<_RollupEditorDialog> createState() => _RollupEditorDialogState();
}

class _RollupEditorDialogState extends State<_RollupEditorDialog> {
  final _formKey = GlobalKey<FormState>();
  late final _nameController = TextEditingController(
    text: widget.initialName ?? 'databaseRollup.defaultName'.tr(),
  );
  late final List<FieldInfo> _relationFields = widget
      .databaseController.fieldController.fieldInfos
      .where((field) => field.fieldType == FieldType.Relation)
      .toList(growable: false);

  String? _relationFieldId;
  String? _targetFieldId;
  RollupAggregation _aggregation = RollupAggregation.countAll;
  Future<List<RollupTargetProperty>>? _targetFieldsFuture;
  List<RollupTargetProperty> _targetFields = const [];
  int _targetFieldsRequestNumber = 0;
  String? _saveError;
  bool _isSaving = false;

  @override
  void initState() {
    super.initState();
    // Do not silently substitute a different Relation when editing a
    // definition whose original source disappeared.
    _relationFieldId = widget.initialDefinition != null
        ? (_relationFields.any((field) =>
                field.id == widget.initialDefinition!.relationFieldId,)
            ? widget.initialDefinition!.relationFieldId
            : null)
        : _relationFields.firstOrNull?.id;
    _targetFieldId = widget.initialDefinition?.targetFieldId;
    _aggregation =
        widget.initialDefinition?.aggregation ?? RollupAggregation.countAll;
    if (_relationFieldId != null) {
      _loadTargetFields(_relationFieldId!, preserveTargetField: true);
    }
  }

  @override
  void dispose() {
    _nameController.dispose();
    super.dispose();
  }

  void _loadTargetFields(
    String relationFieldId, {
    bool preserveTargetField = false,
  }) {
    final requestNumber = ++_targetFieldsRequestNumber;
    final previousTargetFieldId = _targetFieldId;
    setState(() {
      if (!preserveTargetField) _targetFieldId = null;
      _targetFields = const [];
      _targetFieldsFuture = RollupFieldService.targetPropertiesForRelation(
        databaseController: widget.databaseController,
        relationFieldId: relationFieldId,
        rootFieldId: widget.initialFieldId,
      );
    });
    _targetFieldsFuture!.then((fields) {
      if (!mounted || requestNumber != _targetFieldsRequestNumber) return;
      setState(() {
        _targetFields = fields;
        if (_targetFieldId == null ||
            !fields.any((field) => field.id == _targetFieldId)) {
          _targetFieldId = preserveTargetField && previousTargetFieldId != null
              ? previousTargetFieldId
              : fields.firstOrNull?.id;
        }
        final options = _availableAggregations(_selectedTargetField);
        if (!preserveTargetField &&
            !options.contains(_aggregation) &&
            options.isNotEmpty) {
          _aggregation = options.first;
        }
      });
    }).catchError((Object _) {
      if (mounted && requestNumber == _targetFieldsRequestNumber) {
        setState(() => _targetFields = const []);
      }
    });
  }

  RollupTargetProperty? get _selectedTargetField =>
      _targetFields.where((field) => field.id == _targetFieldId).firstOrNull;

  List<RollupAggregation> _availableAggregations(
      RollupTargetProperty? targetField,) {
    final aggregations = <RollupAggregation>[
      RollupAggregation.showOriginal,
      RollupAggregation.showUnique,
      RollupAggregation.countAll,
      RollupAggregation.countValues,
      RollupAggregation.countUnique,
      RollupAggregation.countEmpty,
      RollupAggregation.countNotEmpty,
      RollupAggregation.percentEmpty,
      RollupAggregation.percentNotEmpty,
    ];
    if (targetField?.scalarType == FieldType.Number) {
      aggregations.addAll([
        RollupAggregation.sum,
        RollupAggregation.average,
        RollupAggregation.median,
        RollupAggregation.minimum,
        RollupAggregation.maximum,
        RollupAggregation.range,
      ]);
    }
    if (targetField?.scalarType == FieldType.DateTime ||
        targetField?.scalarType == FieldType.CreatedTime ||
        targetField?.scalarType == FieldType.LastEditedTime) {
      aggregations.addAll([
        RollupAggregation.earliestDate,
        RollupAggregation.latestDate,
        RollupAggregation.dateRange,
      ]);
    }
    return aggregations;
  }

  Future<void> _save() async {
    if (_isSaving) return;
    if (!_formKey.currentState!.validate()) return;
    if (_relationFieldId == null || _targetFieldId == null) return;
    final draft = RollupDraft(
      name: _nameController.text.trim(),
      definition: RollupDefinition(
        relationFieldId: _relationFieldId!,
        targetFieldId: _targetFieldId!,
        aggregation: _aggregation,
      ),
    );
    final onSave = widget.onSave;
    if (onSave == null) {
      Navigator.of(context).pop(draft);
      return;
    }

    FocusScope.of(context).unfocus();
    setState(() {
      _isSaving = true;
      _saveError = null;
    });
    String? saveError;
    try {
      saveError = await onSave(draft);
    } catch (_) {
      saveError = 'notionParity.saveFailed'.tr();
    }
    if (!mounted) return;
    if (saveError != null && saveError.trim().isEmpty) {
      saveError = 'notionParity.saveFailed'.tr();
    }
    setState(() {
      _isSaving = false;
      _saveError = saveError;
    });
    if (saveError == null) Navigator.of(context).pop(draft);
  }

  @override
  Widget build(BuildContext context) {
    final isEditing = widget.initialDefinition != null;
    return PopScope<RollupDraft>(
      canPop: !_isSaving,
      child: AlertDialog(
        backgroundColor: Theme.of(context).colorScheme.surface,
        elevation: 3,
        shape: computedPropertyDialogShape(context),
        insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
        titlePadding: const EdgeInsetsDirectional.fromSTEB(18, 16, 18, 6),
        contentPadding: const EdgeInsetsDirectional.fromSTEB(18, 8, 18, 12),
        actionsPadding: const EdgeInsetsDirectional.fromSTEB(12, 0, 12, 12),
        titleTextStyle: Theme.of(context).textTheme.titleLarge,
        contentTextStyle: Theme.of(context).textTheme.bodyMedium,
        title: Text(isEditing ? 'ویرایش Rollup' : 'ساخت ویژگی Rollup'),
        content: SizedBox(
          width: 340,
          child: AbsorbPointer(
            absorbing: _isSaving,
            child: Form(
              key: _formKey,
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    TextFormField(
                      controller: _nameController,
                      autofocus: true,
                      textAlign: TextAlign.start,
                      style: Theme.of(context).textTheme.bodyMedium,
                      decoration: const InputDecoration(
                        labelText: 'نام ویژگی',
                      ),
                      validator: (value) =>
                          value == null || value.trim().isEmpty
                              ? 'نام را وارد کن.'
                              : null,
                    ),
                    const SizedBox(height: 16),
                    if (_relationFields.isEmpty)
                      const Text(
                          'برای ساخت Rollup ابتدا یک ویژگی Relation بساز.',)
                    else
                      DropdownButtonFormField<String>(
                        isExpanded: true,
                        isDense: true,
                        style: Theme.of(context).textTheme.bodyMedium,
                        value: _relationFieldId,
                        decoration: const InputDecoration(
                          labelText: 'ویژگی ارتباطی',
                        ),
                        items: [
                          for (final field in _relationFields)
                            DropdownMenuItem(
                              value: field.id,
                              child: Text(field.name,
                                  overflow: TextOverflow.ellipsis,),
                            ),
                        ],
                        onChanged: (value) {
                          if (value == null) return;
                          setState(() => _relationFieldId = value);
                          _loadTargetFields(value);
                        },
                        validator: (value) => value == null
                            ? 'یک ویژگی ارتباطی را انتخاب کن.'
                            : null,
                      ),
                    const SizedBox(height: 12),
                    if (_relationFieldId != null)
                      FutureBuilder<List<RollupTargetProperty>>(
                        future: _targetFieldsFuture,
                        builder: (context, snapshot) {
                          if (snapshot.hasError) {
                            final error = snapshot.error;
                            return Text(error is FormatException
                                ? error.message.toString()
                                : 'databaseFormulaGraph.relatedReadFailed'
                                    .tr(),);
                          }
                          if (!snapshot.hasData) {
                            return const LinearProgressIndicator();
                          }
                          final fields = snapshot.data!;
                          if (fields.isEmpty) {
                            return const Text(
                                'در دیتابیس مقصد ویژگی‌ای پیدا نشد.',);
                          }
                          return DropdownButtonFormField<String>(
                            isExpanded: true,
                            isDense: true,
                            style: Theme.of(context).textTheme.bodyMedium,
                            value: fields
                                    .any((field) => field.id == _targetFieldId)
                                ? _targetFieldId
                                : null,
                            decoration: const InputDecoration(
                              labelText: 'ویژگی مقصد',
                            ),
                            items: [
                              for (final field in fields)
                                DropdownMenuItem(
                                  value: field.id,
                                  child: Text(
                                    field.isRollup
                                        ? 'databaseFormulaGraph.nestedProperty'
                                            .tr(args: [field.name])
                                        : field.name,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                            ],
                            onChanged: (value) => setState(() {
                              _targetFieldId = value;
                              final options =
                                  _availableAggregations(_selectedTargetField);
                              if (!options.contains(_aggregation) &&
                                  options.isNotEmpty) {
                                _aggregation = options.first;
                              }
                            }),
                            validator: (value) => value == null
                                ? 'یک ویژگی مقصد را انتخاب کن.'
                                : null,
                          );
                        },
                      ),
                    if (isEditing &&
                        (_relationFieldId == null ||
                            (_targetFields.isNotEmpty &&
                                _selectedTargetField == null) ||
                            (_selectedTargetField != null &&
                                !_availableAggregations(_selectedTargetField)
                                    .contains(_aggregation))))
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Text(
                          'databaseFormulaGraph.savedTargetUnavailable'.tr(),
                          style: TextStyle(
                              color: Theme.of(context).colorScheme.error,),
                        ),
                      ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<RollupAggregation>(
                      isExpanded: true,
                      isDense: true,
                      style: Theme.of(context).textTheme.bodyMedium,
                      value: _availableAggregations(_selectedTargetField)
                              .contains(_aggregation)
                          ? _aggregation
                          : null,
                      decoration: const InputDecoration(
                        labelText: 'محاسبه',
                      ),
                      items: [
                        for (final aggregation
                            in _availableAggregations(_selectedTargetField))
                          DropdownMenuItem(
                            value: aggregation,
                            child: Text(aggregation.persianLabel),
                          ),
                      ],
                      onChanged: _selectedTargetField == null
                          ? null
                          : (value) {
                              if (value != null) {
                                  setState(() => _aggregation = value);
                              }
                            },
                    ),
                    if (_saveError != null) ...[
                      const SizedBox(height: 8),
                      Semantics(
                        liveRegion: true,
                        child: Text(
                          _saveError!,
                          style:
                              Theme.of(context).textTheme.bodySmall?.copyWith(
                                    color: Theme.of(context).colorScheme.error,
                                  ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: _isSaving ? null : () => Navigator.of(context).pop(),
            child: const Text('انصراف'),
          ),
          FilledButton(
            onPressed: _isSaving ||
                    _relationFieldId == null ||
                    _targetFieldId == null ||
                    !_targetFields.any((field) => field.id == _targetFieldId) ||
                    !_availableAggregations(_selectedTargetField)
                        .contains(_aggregation)
                ? null
                : _save,
            child: _isSaving
                ? Semantics(
                    label: 'databaseFormulaGraph.saving'.tr(),
                    child: const SizedBox.square(
                      dimension: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                  )
                : Text(isEditing ? 'ذخیره' : 'ساخت ویژگی'),
          ),
        ],
      ),
    );
  }
}
