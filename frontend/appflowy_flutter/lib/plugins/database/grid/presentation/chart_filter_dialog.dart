import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/domain/chart_filter.dart';
import 'package:appflowy/shared/date/localized_date_picker.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

class ChartFilterDialog extends StatefulWidget {
  const ChartFilterDialog({
    super.key,
    required this.fields,
    required this.initial,
    this.depth = 0,
  });
  final List<FieldInfo> fields;
  final ChartFilterSettings initial;
  final int depth;

  @override
  State<ChartFilterDialog> createState() => _ChartFilterDialogState();
}

class _ChartFilterDialogState extends State<ChartFilterDialog> {
  late final _rules = [...widget.initial.rules];
  late final _groups = [...widget.initial.groups];
  late bool _any = widget.initial.matchAny;
  late bool _needsReset = widget.initial.malformed;

  ChartFilterSettings get _draft =>
      ChartFilterSettings(
        matchAny: _any,
        rules: List.unmodifiable(_rules),
        groups: List.unmodifiable(_groups),
      );

  Future<void> _edit([int? index]) async {
    final result = await showDialog<ChartFilterRule>(context: context,
      builder: (_) => _RuleDialog(fields: widget.fields,
        initial: index == null ? null : _rules[index],),);
    if (!mounted || result == null) return;
    setState(() {
      if (index == null) { _rules.add(result); }
      else { _rules[index] = result; }
    });
  }

  Future<void> _editGroup([int? index]) async {
    final result = await showDialog<ChartFilterSettings>(
      context: context,
      builder: (_) => ChartFilterDialog(
        fields: widget.fields,
        initial: index == null ? const ChartFilterSettings() : _groups[index],
        depth: widget.depth + 1,
      ),
    );
    if (!mounted || result == null) return;
    setState(() {
      if (index == null) {
        _groups.add(result);
      } else {
        _groups[index] = result;
      }
    });
  }

  String _description(ChartFilterRule rule, FieldInfo? field) {
    final op = 'databaseChartFilter.op_${rule.operator.name}'.tr();
    if (!chartOperatorNeedsValue(rule.operator)) return op;
    var value = rule.value;
    if (field != null) {
      if (field.fieldType == FieldType.DateTime) {
        final date = chartFilterDate(value);
        if (date != null) value = formatAppFlowyDate(context, date);
      } else if (field.fieldType == FieldType.SingleSelect || field.fieldType == FieldType.MultiSelect) {
        try {
          value = chartFilterOptions(field).firstWhereOrNull((option) => option.id == value)?.name ?? value;
        } catch (_) {}
      }
    }
    return '$op · $value';
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    scrollable: true,
    title: Text((widget.depth == 0
            ? 'databaseChartFilter.title'
            : 'databaseChartFilter.groupTitle')
        .tr(),),
    content: SizedBox(width: 440, child: Column(mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (widget.depth == 0) Text('databaseChartFilter.hint'.tr()),
        if (_needsReset) ...[
          Text('databaseChartFilter.invalid'.tr(), style: TextStyle(color: Theme.of(context).colorScheme.error)),
          TextButton(onPressed: () => setState(() {
            _needsReset = false;
            _rules.clear();
            _groups.clear();
          }),
            child: Text('databaseChartFilter.clear'.tr()),),
        ] else ...[
          DropdownButtonFormField<bool>(value: _any, isExpanded: true,
            decoration: InputDecoration(labelText: 'databaseChartFilter.mode'.tr()),
            items: [
              DropdownMenuItem(value: false, child: Text('databaseChartFilter.all'.tr())),
              DropdownMenuItem(value: true, child: Text('databaseChartFilter.any'.tr())),
            ], onChanged: (value) { if (value != null) setState(() => _any = value); },),
          for (var i = 0; i < _rules.length; i++) _ruleTile(i),
          if (_draft.ruleCount < ChartFilterSettings.maxRules &&
              widget.fields.any((field) => chartOperators(field.fieldType).isNotEmpty))
            TextButton.icon(onPressed: () => _edit(), icon: const Icon(Icons.add),
              label: Text('databaseChartFilter.add'.tr()),),
          if (widget.depth < ChartFilterSettings.maxNestingDepth &&
              _groups.length < ChartFilterSettings.maxGroupsPerLevel &&
              _draft.groupCount < ChartFilterSettings.maxGroups)
            TextButton.icon(
              onPressed: () => _editGroup(),
              icon: const Icon(Icons.account_tree_outlined),
              label: Text('databaseChartFilter.addGroup'.tr()),
            ),
          for (var i = 0; i < _groups.length; i++) _groupTile(i),
          if (_draft.hasConditions)
            TextButton(onPressed: () => setState(() {
              _rules.clear();
              _groups.clear();
            }),
              child: Text('databaseChartFilter.clear'.tr()),),
        ],
      ],),),
    actions: [
      TextButton(onPressed: () => Navigator.pop(context), child: Text('databaseChartFilter.cancel'.tr())),
      FilledButton(onPressed: !_needsReset && _draft.isValidFor(widget.fields)
          ? () => Navigator.pop(context, _draft) : null,
        child: Text('databaseChartFilter.save'.tr()),),
    ],
  );

  Widget _groupTile(int index) {
    final group = _groups[index];
    final mode = group.matchAny
        ? 'databaseChartFilter.any'.tr()
        : 'databaseChartFilter.all'.tr();
    return ListTile(
      key: ValueKey('chart-filter-group-$index'),
      contentPadding: EdgeInsets.zero,
      leading: const Icon(Icons.account_tree_outlined),
      title: Text(
        'databaseChartFilter.group'.tr(args: ['${index + 1}']),
      ),
      subtitle: Text('$mode · ${group.ruleCount}'),
      onTap: () => _editGroup(index),
      trailing: IconButton(
        tooltip: 'databaseChartFilter.removeGroup'.tr(),
        icon: const Icon(Icons.close),
        onPressed: () => setState(() => _groups.removeAt(index)),
      ),
    );
  }

  Widget _ruleTile(int i) {
    final rule = _rules[i];
    final field = widget.fields.firstWhereOrNull((item) => item.id == rule.fieldId);
    final valid = rule.isValidFor(widget.fields);
    return ListTile(contentPadding: EdgeInsets.zero,
      title: Text(field?.name ?? 'databaseChartFilter.missingField'.tr()),
      subtitle: Text(valid ? _description(rule, field) : 'databaseChartFilter.invalid'.tr(),
        style: valid ? null : TextStyle(color: Theme.of(context).colorScheme.error),),
      onTap: () => _edit(i),
      trailing: IconButton(tooltip: 'databaseChartFilter.remove'.tr(),
        icon: const Icon(Icons.close), onPressed: () => setState(() => _rules.removeAt(i)),),);
  }
}

class _RuleDialog extends StatefulWidget {
  const _RuleDialog({required this.fields, this.initial});
  final List<FieldInfo> fields;
  final ChartFilterRule? initial;
  @override
  State<_RuleDialog> createState() => _RuleDialogState();
}

class _RuleDialogState extends State<_RuleDialog> {
  List<FieldInfo> get _fields => widget.fields.where((f) => chartOperators(f.fieldType).isNotEmpty).toList();
  FieldInfo? _field;
  ChartFilterOperator? _operator;
  final _text = TextEditingController();
  String _value = '';

  @override
  void initState() {
    super.initState();
    final initial = widget.initial;
    _field = _fields.firstWhereOrNull((f) => f.id == initial?.fieldId) ?? _fields.firstOrNull;
    final field = _field;
    if (field != null) {
      final ops = chartOperators(field.fieldType);
      if (initial != null && initial.fieldType == field.fieldType.value && ops.contains(initial.operator)) {
        _operator = initial.operator;
        _value = initial.value;
      } else { _operator = ops.first; }
    }
    _text.text = _value;
  }
  @override
  void dispose() { _text.dispose(); super.dispose(); }

  ChartFilterRule? get _rule {
    final field = _field;
    final op = _operator;
    if (field == null || op == null) return null;
    return ChartFilterRule(fieldId: field.id, fieldType: field.fieldType.value,
      operator: op, value: chartOperatorNeedsValue(op) ? _value : '',);
  }

  void _resetValue() { _value = ''; _text.clear(); }

  Future<void> _pickDate() async {
    final result = await showAppFlowyDatePicker(context: context,
      initialDate: chartFilterDate(_value) ?? DateTime.now(),
      firstDate: DateTime(1900), lastDate: DateTime(2100, 12, 31),);
    if (mounted && result != null) setState(() => _value = chartDateString(result));
  }

  Widget _valueWidget(FieldInfo field) {
    if (field.fieldType == FieldType.DateTime) {
      final selected = chartFilterDate(_value);
      return OutlinedButton.icon(onPressed: _pickDate, icon: const Icon(Icons.calendar_today_outlined),
        label: Text(selected == null ? 'databaseChartFilter.value'.tr() : formatAppFlowyDate(context, selected)),);
    }
    if (field.fieldType == FieldType.SingleSelect || field.fieldType == FieldType.MultiSelect) {
      List<SelectOptionPB> options;
      try { options = chartFilterOptions(field); } catch (_) { options = []; }
      return DropdownButtonFormField<String>(
        key: ValueKey('option-${field.id}'),
        value: options.any((item) => item.id == _value) ? _value : null,
        isExpanded: true,
        decoration: InputDecoration(labelText: 'databaseChartFilter.value'.tr()),
        items: [for (final item in options) DropdownMenuItem(value: item.id, child: Text(item.name, overflow: TextOverflow.ellipsis))],
        onChanged: (value) => setState(() => _value = value ?? ''),
      );
    }
    return TextField(controller: _text, onChanged: (value) => setState(() => _value = value),
      keyboardType: field.fieldType == FieldType.Number
          ? const TextInputType.numberWithOptions(decimal: true, signed: true) : TextInputType.text,
      decoration: InputDecoration(labelText: 'databaseChartFilter.value'.tr()),);
  }

  @override
  Widget build(BuildContext context) {
    final field = _field;
    final rule = _rule;
    return AlertDialog(scrollable: true, title: Text('databaseChartFilter.condition'.tr()),
      content: SizedBox(width: 360, child: Column(mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          DropdownButtonFormField<String>(value: field?.id, isExpanded: true,
            decoration: InputDecoration(labelText: 'databaseChartFilter.field'.tr()),
            items: [for (final item in _fields) DropdownMenuItem(value: item.id, child: Text(item.name, overflow: TextOverflow.ellipsis))],
            onChanged: (id) {
              if (id == null) return;
              setState(() {
                _field = _fields.firstWhere((item) => item.id == id);
                _operator = chartOperators(_field!.fieldType).first;
                _resetValue();
              });
            },),
          if (field != null) ...[
            const SizedBox(height: 12),
            DropdownButtonFormField<ChartFilterOperator>(key: ValueKey(field.id),
              value: _operator, isExpanded: true,
              decoration: InputDecoration(labelText: 'databaseChartFilter.operator'.tr()),
              items: [for (final op in chartOperators(field.fieldType))
                DropdownMenuItem(value: op, child: Text('databaseChartFilter.op_${op.name}'.tr())),],
              onChanged: (op) {
                if (op == null) return;
                setState(() { _operator = op; _resetValue(); });
              },),
            if (_operator != null && chartOperatorNeedsValue(_operator!)) ...[
              const SizedBox(height: 12), _valueWidget(field),
            ],
          ],
        ],),),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text('databaseChartFilter.cancel'.tr())),
        FilledButton(onPressed: rule != null && rule.isValidFor(widget.fields)
            ? () => Navigator.pop(context, rule) : null, child: Text('databaseChartFilter.save'.tr()),),
      ],);
  }
}
