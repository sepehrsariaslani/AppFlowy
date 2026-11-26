import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:collection/collection.dart';
import 'package:flutter/material.dart';

class RollupDraft {
  const RollupDraft({required this.name, required this.definition});

  final String name;
  final RollupDefinition definition;
}

Future<RollupDraft?> showRollupEditorDialog({
  required BuildContext context,
  required DatabaseController databaseController,
  String? initialName,
  String? initialFieldId,
  RollupDefinition? initialDefinition,
}) {
  return showDialog<RollupDraft>(
    context: context,
    builder: (context) => _RollupEditorDialog(
      databaseController: databaseController,
      initialName: initialName,
      initialFieldId: initialFieldId,
      initialDefinition: initialDefinition,
    ),
  );
}

class _RollupEditorDialog extends StatefulWidget {
  const _RollupEditorDialog({
    required this.databaseController,
    this.initialName,
    this.initialFieldId,
    this.initialDefinition,
  });

  final DatabaseController databaseController;
  final String? initialName;
  final String? initialFieldId;
  final RollupDefinition? initialDefinition;

  @override
  State<_RollupEditorDialog> createState() => _RollupEditorDialogState();
}

class _RollupEditorDialogState extends State<_RollupEditorDialog> {
  final _formKey = GlobalKey<FormState>();
  late final _nameController = TextEditingController(
    text: widget.initialName ?? 'Rollup جدید',
  );
  late final List<FieldInfo> _relationFields = widget
      .databaseController.fieldController.fieldInfos
      .where((field) => field.fieldType == FieldType.Relation)
      .toList(growable: false);

  String? _relationFieldId;
  String? _targetFieldId;
  RollupAggregation _aggregation = RollupAggregation.countAll;
  Future<List<FieldInfo>>? _targetFieldsFuture;
  List<FieldInfo> _targetFields = const [];
  int _targetFieldsRequestNumber = 0;

  @override
  void initState() {
    super.initState();
    _relationFieldId = _relationFields.any(
      (field) => field.id == widget.initialDefinition?.relationFieldId,
    )
        ? widget.initialDefinition!.relationFieldId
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
      _targetFieldsFuture = RollupFieldService.targetFieldsForRelation(
        databaseController: widget.databaseController,
        relationFieldId: relationFieldId,
      );
    });
    _targetFieldsFuture!.then((fields) {
      if (!mounted || requestNumber != _targetFieldsRequestNumber) return;
      setState(() {
        _targetFields = fields;
        if (_targetFieldId == null ||
            !fields.any((field) => field.id == _targetFieldId)) {
          final previousIsAvailable = preserveTargetField &&
              fields.any((field) => field.id == previousTargetFieldId);
          _targetFieldId = previousIsAvailable
              ? previousTargetFieldId
              : fields.firstOrNull?.id;
        }
        final options = _availableAggregations(_selectedTargetField);
        if (!options.contains(_aggregation) && options.isNotEmpty) {
          _aggregation = options.first;
        }
      });
    }).catchError((Object _) {
      if (mounted && requestNumber == _targetFieldsRequestNumber) {
        setState(() => _targetFields = const []);
      }
    });
  }

  FieldInfo? get _selectedTargetField =>
      _targetFields.where((field) => field.id == _targetFieldId).firstOrNull;

  List<RollupAggregation> _availableAggregations(FieldInfo? targetField) {
    final aggregations = <RollupAggregation>[
      RollupAggregation.showOriginal,
      RollupAggregation.showUnique,
      RollupAggregation.countAll,
      RollupAggregation.countValues,
      RollupAggregation.countUnique,
      RollupAggregation.percentEmpty,
      RollupAggregation.percentNotEmpty,
    ];
    if (targetField?.fieldType == FieldType.Number) {
      aggregations.addAll([
        RollupAggregation.sum,
        RollupAggregation.average,
        RollupAggregation.median,
        RollupAggregation.minimum,
        RollupAggregation.maximum,
        RollupAggregation.range,
      ]);
    }
    if (targetField?.fieldType == FieldType.DateTime ||
        targetField?.fieldType == FieldType.CreatedTime ||
        targetField?.fieldType == FieldType.LastEditedTime) {
      aggregations.addAll([
        RollupAggregation.earliestDate,
        RollupAggregation.latestDate,
        RollupAggregation.dateRange,
      ]);
    }
    return aggregations;
  }

  void _save() {
    if (!_formKey.currentState!.validate()) return;
    if (_relationFieldId == null || _targetFieldId == null) return;
    Navigator.of(context).pop(
      RollupDraft(
        name: _nameController.text.trim(),
        definition: RollupDefinition(
          relationFieldId: _relationFieldId!,
          targetFieldId: _targetFieldId!,
          aggregation: _aggregation,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isEditing = widget.initialDefinition != null;
    return AlertDialog(
      title: Text(isEditing ? 'ویرایش Rollup' : 'ساخت ویژگی Rollup'),
      content: SizedBox(
        width: 520,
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
                  decoration: const InputDecoration(
                    labelText: 'نام ویژگی',
                    border: OutlineInputBorder(),
                  ),
                  validator: (value) => value == null || value.trim().isEmpty
                      ? 'نام را وارد کن.'
                      : null,
                ),
                const SizedBox(height: 16),
                if (_relationFields.isEmpty)
                  const Text('برای ساخت Rollup ابتدا یک ویژگی Relation بساز.')
                else
                  DropdownButtonFormField<String>(
                    value: _relationFieldId,
                    decoration: const InputDecoration(
                      labelText: 'ویژگی ارتباطی',
                      border: OutlineInputBorder(),
                    ),
                    items: [
                      for (final field in _relationFields)
                        DropdownMenuItem(
                          value: field.id,
                          child: Text(field.name),
                        ),
                    ],
                    onChanged: (value) {
                      if (value == null) return;
                      setState(() => _relationFieldId = value);
                      _loadTargetFields(value);
                    },
                    validator: (value) =>
                        value == null ? 'یک ویژگی ارتباطی را انتخاب کن.' : null,
                  ),
                const SizedBox(height: 12),
                if (_relationFieldId != null)
                  FutureBuilder<List<FieldInfo>>(
                    future: _targetFieldsFuture,
                    builder: (context, snapshot) {
                      if (snapshot.hasError) {
                        return const Text(
                          'دیتابیس مقصد این Relation در دسترس نیست یا تنظیم نشده است.',
                        );
                      }
                      if (!snapshot.hasData) {
                        return const LinearProgressIndicator();
                      }
                      final fields = snapshot.data!;
                      if (fields.isEmpty) {
                        return const Text('در دیتابیس مقصد ویژگی‌ای پیدا نشد.');
                      }
                      return DropdownButtonFormField<String>(
                        value: fields.any((field) => field.id == _targetFieldId)
                            ? _targetFieldId
                            : null,
                        decoration: const InputDecoration(
                          labelText: 'ویژگی مقصد',
                          border: OutlineInputBorder(),
                        ),
                        items: [
                          for (final field in fields)
                            DropdownMenuItem(
                              value: field.id,
                              child: Text(field.name),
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
                const SizedBox(height: 12),
                DropdownButtonFormField<RollupAggregation>(
                  value: _aggregation,
                  decoration: const InputDecoration(
                    labelText: 'محاسبه',
                    border: OutlineInputBorder(),
                  ),
                  items: [
                    for (final aggregation
                        in _availableAggregations(_selectedTargetField))
                      DropdownMenuItem(
                        value: aggregation,
                        child: Text(aggregation.persianLabel),
                      ),
                  ],
                  onChanged: (value) {
                    if (value != null) setState(() => _aggregation = value);
                  },
                ),
              ],
            ),
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('انصراف'),
        ),
        FilledButton(
          onPressed: _relationFieldId == null ||
                  _targetFieldId == null ||
                  !_targetFields.any((field) => field.id == _targetFieldId)
              ? null
              : _save,
          child: Text(isEditing ? 'ذخیره' : 'ساخت ویژگی'),
        ),
      ],
    );
  }
}
