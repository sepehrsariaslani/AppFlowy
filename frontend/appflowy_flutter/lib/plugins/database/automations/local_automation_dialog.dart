import 'dart:convert';

import 'package:appflowy/plugins/database/domain/bulk_cell_service.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:shamsi_date/shamsi_date.dart';
import 'package:uuid/uuid.dart';

/// The native engine rejects server workspaces and stale view/row identity.
/// Supports reusable manual and direct-edit checkbox plans in one local row.
class LocalAutomationButton extends StatefulWidget {
  const LocalAutomationButton({
    super.key,
    required this.viewId,
    required this.rowId,
    this.compact = true,
  });

  final String viewId;
  final String rowId;
  final bool compact;

  @override
  State<LocalAutomationButton> createState() => _LocalAutomationButtonState();
}

class _LocalAutomationButtonState extends State<LocalAutomationButton> {
  late Future<bool> _available = _isLocal();

  @override
  void didUpdateWidget(covariant LocalAutomationButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.viewId != widget.viewId || oldWidget.rowId != widget.rowId) {
      _available = _isLocal();
    }
  }

  Future<bool> _isLocal() async {
    try {
      final profile =
          (await UserBackendService.getCurrentUserProfile()).getOrThrow();
      return profile.userAuthType == AuthTypePB.Local &&
          profile.workspaceType == WorkspaceTypePB.LocalW;
    } catch (_) {
      return false;
    }
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<bool>(
      future: _available,
      builder: (context, snapshot) {
        if (snapshot.data != true) return const SizedBox.shrink();
        void open() {
          showDatabaseFeatureDialog<void>(
            context: context,
            builder: (_) => LocalAutomationDialog(
              viewId: widget.viewId,
              rowId: widget.rowId,
            ),
          );
        }

        final label = 'databaseAutomation.title'.tr();
        if (widget.compact) {
          return IconButton(
            tooltip: label,
            visualDensity: VisualDensity.compact,
            icon: const Icon(Icons.bolt_outlined, size: 18),
            onPressed: open,
          );
        }
        return TextButton.icon(
          onPressed: open,
          icon: const Icon(Icons.bolt_outlined),
          label: Text(label),
        );
      },
    );
  }
}

class _Step {
  const _Step(this.fieldId, this.checked, {this.isText = false, this.text = '', this.isNumber = false, this.comparison = 'equal'});
  final String? fieldId;
  final bool checked;
  final bool isText;
  final String text;
  final bool isNumber;
  final String comparison;
  FieldType get fieldType => isNumber ? FieldType.Number : isText ? FieldType.RichText : FieldType.Checkbox;
  static const comparisons = ['equal', 'not_equal', 'greater', 'greater_or_equal', 'less', 'less_or_equal'];

  Map<String, Object> json(String kind) => isNumber
      ? kind == 'checkbox_equals'
          ? {'kind': 'number_compare', 'field_id': fieldId!, 'comparison': comparison, 'value': text}
          : {'kind': 'set_number', 'field_id': fieldId!, 'value': text}
      : isText
      ? kind == 'checkbox_equals'
          ? {'kind': 'text_is_empty', 'field_id': fieldId!, 'empty': checked}
          : {'kind': 'set_text', 'field_id': fieldId!, 'text': text}
      : {'kind': kind, 'field_id': fieldId!, 'checked': checked};

  factory _Step.fromJson(Object? value, String kind) {
    final json = value as Map<String, dynamic>;
    if (json['field_id'] is! String) throw const FormatException();
    final id = json['field_id'] as String;
    if (kind == 'checkbox_equals' && json['kind'] == 'number_compare' &&
        json.length == 4 && comparisons.contains(json['comparison']) && json['value'] is String &&
        _validNumber(json['value'] as String)) {
      return _Step(id, true, isNumber: true, text: json['value'] as String, comparison: json['comparison'] as String);
    }
    if (kind == 'set_checkbox' && json['kind'] == 'set_number' &&
        json.length == 3 && json['value'] is String && _validNumber(json['value'] as String)) {
      return _Step(id, true, isNumber: true, text: json['value'] as String);
    }
    if (json.length != 3) throw const FormatException();
    if (json['kind'] == kind && json['checked'] is bool) {
      return _Step(id, json['checked'] as bool);
    }
    if (kind == 'checkbox_equals' && json['kind'] == 'text_is_empty' && json['empty'] is bool) {
      return _Step(id, json['empty'] as bool, isText: true);
    }
    if (kind == 'set_checkbox' && json['kind'] == 'set_text' && json['text'] is String &&
        _validText(json['text'] as String)) {
      return _Step(id, true, isText: true, text: json['text'] as String);
    }
    throw const FormatException();
  }

  static String _normalizeNumber(String value) => String.fromCharCodes(value.runes.map((r) {
    if (r >= 0x06f0 && r <= 0x06f9) return r - 0x06f0 + 48;
    if (r >= 0x0660 && r <= 0x0669) return r - 0x0660 + 48;
    if (r == 0x066b) return 46;
    return r;
  }));

  static bool _validNumber(String value) =>
      RegExp(r'^-?[0-9]+(\.[0-9]+)? => utf8.encode(value).length <= 256 &&
      !value.runes.any((r) => (r < 32 && r != 9 && r != 10) || (r >= 127 && r <= 159));
}

class _Rule {
  const _Rule({
    required this.id,
    required this.revision,
    required this.name,
    required this.enabled,
    required this.mode,
    required this.triggerKind,
    required this.triggerStep,
    required this.conditions,
    required this.actions,
  });
  final String id;
  final int revision;
  final String name;
  final bool enabled;
  final String mode;
  final String triggerKind;
  final _Step? triggerStep;
  final List<_Step> conditions;
  final List<_Step> actions;

  factory _Rule.fromJson(Object? value, Map<String, String> scope) {
    final json = value as Map<String, dynamic>;
    final storedScope = json['scope'] as Map<String, dynamic>;
    if (json['schema_version'] != 1 ||
        storedScope.length != scope.length ||
        scope.entries.any((e) => storedScope[e.key] != e.value) ||
        !['all', 'any'].contains(json['condition_mode'])) {
      throw const FormatException();
    }
    final trigger = json['trigger'];
    _Step? triggerStep;
    var triggerKind = 'manual';
    if (trigger != 'manual') {
      final raw = trigger as Map<String, dynamic>;
      if (raw.length != 1) throw const FormatException();
      triggerKind = raw.keys.single;
      if (!['checkbox_changed', 'checkbox_toggled', 'text_changed'].contains(triggerKind)) {
        throw const FormatException();
      }
      final step = raw[triggerKind] as Map<String, dynamic>;
      final directed = triggerKind == 'checkbox_changed';
      if (step.length != (directed ? 2 : 1) || step['field_id'] is! String ||
          (directed && step['checked'] is! bool)) {
        throw const FormatException();
      }
      triggerStep = _Step(step['field_id'] as String, directed ? step['checked'] as bool : true);
    }
    final rawConditions = json['conditions'] as List;
    final always = rawConditions.length == 1 &&
        rawConditions.first is Map<String, dynamic> &&
        (rawConditions.first as Map<String, dynamic>).length == 1 &&
        rawConditions.first['kind'] == 'always';
    if (always && json['condition_mode'] != 'all') throw const FormatException();
    final conditions = always ? <_Step>[] : rawConditions
        .map((step) => _Step.fromJson(step, 'checkbox_equals')).toList();
    final actions = (json['actions'] as List)
        .map((step) => _Step.fromJson(step, 'set_checkbox')).toList();
    if ((!always && conditions.isEmpty) || actions.isEmpty || conditions.length > 8 ||
        actions.length > 8 || (json['revision'] as int) <= 0) {
      throw const FormatException();
    }
    return _Rule(
      id: json['rule_id'] as String,
      revision: json['revision'] as int,
      name: json['name'] as String,
      enabled: json['enabled'] as bool,
      mode: always ? 'always' : json['condition_mode'] as String,
      triggerKind: triggerKind,
      triggerStep: triggerStep,
      conditions: conditions,
      actions: actions,
    );
  }
}

class _Prepared {
  const _Prepared(this.scope, this.fields, this.history, this.rules);
  final Map<String, String> scope;
  final List<FieldPB> fields;
  final List<LocalAutomationRunPB> history;
  final List<_Rule> rules;
}

class LocalAutomationDialog extends StatefulWidget {
  const LocalAutomationDialog({
    super.key,
    required this.viewId,
    required this.rowId,
  });

  final String viewId;
  final String rowId;

  @override
  State<LocalAutomationDialog> createState() => _LocalAutomationDialogState();
}

class _LocalAutomationDialogState extends State<LocalAutomationDialog> {
  late final Future<_Prepared> _prepared = _prepare();
  final _name = TextEditingController();
  final _runId = const Uuid().v4();
  String _draftId = const Uuid().v4();
  _Rule? _selected;
  String _mode = 'all';
  String _triggerKind = 'manual';
  bool get _automatic => _triggerKind != 'manual';
  FieldType get _triggerFieldType => _triggerKind == 'text_changed' ? FieldType.RichText : FieldType.Checkbox;
  Iterable<FieldPB> _triggerFields(_Prepared data) => data.fields.where((field) => field.fieldType == _triggerFieldType);
  _Step _triggerStep = const _Step(null, true);
  List<_Step> _conditions = [const _Step(null, true)];
  List<_Step> _actions = [const _Step(null, true)];
  List<_Rule>? _rules;
  bool _confirmed = false;
  bool _submitted = false;
  bool _busy = false;
  bool _saving = false;
  bool _dispatched = false;
  bool _cancelled = false;
  bool _ruleStorageError = false;
  String? _notice;
  String? _status;
  bool _duplicate = false;
  List<LocalAutomationRunPB>? _newHistory;
  bool _historyUnavailable = false;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<List<LocalAutomationRunPB>> _history(Map<String, String> scope) async {
    final result = await DatabaseEventListLocalAutomationRuns(
      ListLocalAutomationRunsPB(scopeJson: jsonEncode(scope)),
    ).send();
    return result.getOrThrow().items.toList(growable: false);
  }

  Future<List<_Rule>> _loadRules(Map<String, String> scope) async {
    final result = (await DatabaseEventListLocalAutomationRules(
      ListLocalAutomationRunsPB(scopeJson: jsonEncode(scope)),
    ).send()).getOrThrow();
    return (jsonDecode(result.rulesJson) as List)
        .map((json) => _Rule.fromJson(json, scope)).toList(growable: false);
  }

  Future<_Prepared> _prepare() async {
    final user =
        (await UserBackendService.getCurrentUserProfile()).getOrThrow();
    if (user.userAuthType != AuthTypePB.Local ||
        user.workspaceType != WorkspaceTypePB.LocalW) {
      throw StateError('local automation unavailable');
    }
    final workspace =
        (await UserBackendService.getCurrentWorkspace()).getOrThrow();
    final databaseId = (await DatabaseViewBackendService(viewId: widget.viewId)
            .getDatabaseId()).getOrThrow();
    final scope = <String, String>{
      'owner_id': user.id.toString(),
      'workspace_id': workspace.id,
      'database_id': databaseId,
      'view_id': widget.viewId,
      'row_id': widget.rowId,
    };
    final history = await _history(scope);
    final rules = await _loadRules(scope);
    final fields = (await BulkCellService.editableFields(widget.viewId))
        .where((field) => field.fieldType == FieldType.Checkbox || field.fieldType == FieldType.RichText || field.fieldType == FieldType.Number)
        .toList(growable: false);
    return _Prepared(scope, fields, history, rules);
  }

  bool get _locked => _busy || _submitted || _ruleStorageError;

  bool _sameSteps(List<_Step> a, List<_Step> b) =>
      a.length == b.length && List.generate(a.length, (i) =>
        a[i].fieldId == b[i].fieldId && a[i].checked == b[i].checked &&
            a[i].isText == b[i].isText && a[i].isNumber == b[i].isNumber &&
            a[i].comparison == b[i].comparison && a[i].text == b[i].text,
      ).every((value) => value);

  bool get _dirty {
    final rule = _selected;
    return rule != null && (_name.text.trim() != rule.name ||
        _mode != rule.mode || _triggerKind != rule.triggerKind ||
        (_automatic && (_triggerStep.fieldId != rule.triggerStep?.fieldId ||
            (_triggerKind == 'checkbox_changed' && _triggerStep.checked != rule.triggerStep?.checked))) ||
        !_sameSteps(_conditions, rule.conditions) ||
        !_sameSteps(_actions, rule.actions));
  }

  bool _valid(_Prepared data) {
    bool validList(List<_Step> steps) {
      final ids = steps.map((step) => step.fieldId).toList();
      return ids.isNotEmpty && ids.length <= 8 && ids.toSet().length == ids.length &&
          steps.every((step) => data.fields.any((field) =>
              field.id == step.fieldId && field.fieldType == step.fieldType) &&
              (!step.isText || _Step._validText(step.text)) &&
              (!step.isNumber || _Step._validNumber(step.text)));
    }
    return (_mode == 'always' ? _conditions.isEmpty : validList(_conditions)) && validList(_actions) &&
        (!_automatic || _triggerFields(data).any((field) => field.id == _triggerStep.fieldId));
  }

  void _select(_Rule? rule) {
    _selected = rule;
    _draftId = rule?.id ?? const Uuid().v4();
    _name.text = rule?.name ?? '';
    _mode = rule?.mode ?? 'all';
    _triggerKind = rule?.triggerKind ?? 'manual';
    _triggerStep = rule?.triggerStep ?? const _Step(null, true);
    _conditions = rule?.conditions.toList() ?? [const _Step(null, true)];
    _actions = rule?.actions.toList() ?? [const _Step(null, true)];
    _confirmed = false;
    _notice = null;
  }

  void _changed(VoidCallback update) => setState(() {
    update();
    _confirmed = false;
    _notice = null;
  });

  List<Map<String, Object>> _conditionPayload() => _mode == 'always'
      ? [<String, Object>{'kind': 'always'}]
      : _conditions.map((step) => step.json('checkbox_equals')).toList();

  String get _nativeMode => _mode == 'always' ? 'all' : _mode;

  bool _historyFull(_Prepared data) => (_newHistory ?? data.history).length >= 500;

  bool _canRun(_Prepared data) => !_locked && !_historyFull(data) && !_automatic && _confirmed && _valid(data) &&
      (_selected == null || (_selected!.enabled && !_dirty));

  Future<bool> _fresh(_Prepared data, {required bool checkFields}) async {
    final currentUser =
        (await UserBackendService.getCurrentUserProfile()).getOrThrow();
    final currentWorkspace =
        (await UserBackendService.getCurrentWorkspace()).getOrThrow();
    if (currentUser.id.toString() != data.scope['owner_id'] ||
        currentUser.userAuthType != AuthTypePB.Local ||
        currentUser.workspaceType != WorkspaceTypePB.LocalW ||
        currentWorkspace.id != data.scope['workspace_id']) return false;
    if (!checkFields) return true;
    final fresh = await BulkCellService.editableFields(widget.viewId);
    bool sameField(String? id, FieldType expected) {
      final before = data.fields.where((field) => field.id == id).firstOrNull;
      final now = fresh.where((field) => field.id == id).firstOrNull;
      return before != null && now != null &&
          before.fieldType == expected && now.fieldType == expected && now.name == before.name;
    }
    return [..._conditions, ..._actions].every((step) => sameField(step.fieldId, step.fieldType)) &&
        (!_automatic || sameField(_triggerStep.fieldId, _triggerFieldType));
  }

  Future<void> _save(_Prepared data, {required bool enabled, required bool toggle}) async {
    if (_locked) return;
    if (toggle && (_selected == null || _dirty)) return;
    if ((!toggle || enabled) && (!_valid(data) || _name.text.trim().isEmpty)) return;
    final revision = _selected?.revision ?? 0;
    final ruleId = _draftId;
    final payload = <String, Object>{
      'schema_version': 1,
      'rule_id': ruleId,
      'revision': revision,
      'scope': data.scope,
      'name': _name.text.trim(),
      'enabled': enabled,
      'trigger': _automatic
          ? {_triggerKind: {'field_id': _triggerStep.fieldId!,
              if (_triggerKind == 'checkbox_changed') 'checked': _triggerStep.checked}}
          : 'manual',
      'condition_mode': _nativeMode,
      'conditions': _conditionPayload(),
      'actions': _actions.map((step) => step.json('set_checkbox')).toList(),
    };
    setState(() {
      _busy = true;
      _saving = true;
      _notice = null;
      _confirmed = false;
    });
    try {
      if (!await _fresh(data, checkFields: enabled || !toggle)) {
        if (mounted) setState(() => _notice = 'databaseAutomation.ruleRejected');
        return;
      }
      if (!mounted || _cancelled) return;
      final result = (await DatabaseEventSaveLocalAutomationRule(
        SaveLocalAutomationRulePB(ruleJson: jsonEncode(payload)),
      ).send()).getOrThrow();
      final rule = _Rule.fromJson(jsonDecode(result.ruleJson), data.scope);
      if (rule.id != ruleId || rule.enabled != enabled ||
          rule.revision < revision || rule.revision > revision + 1) {
        throw const FormatException();
      }
      final updated = await _loadRules(data.scope);
      if (!mounted || _cancelled) return;
      final current = updated.where((item) => item.id == ruleId).firstOrNull;
      if (current == null || current.revision != rule.revision) {
        throw const FormatException();
      }
      setState(() {
        _rules = updated;
        _select(current);
        _notice = 'databaseAutomation.ruleSaved';
      });
    } catch (_) {
      if (mounted) setState(() {
        _ruleStorageError = true;
        _notice = 'databaseAutomation.ruleSaveUnknown';
      });
    } finally {
      if (mounted) setState(() {
        _busy = false;
        _saving = false;
      });
    }
  }

  Future<void> _toggle(_Prepared data) async {
    final selected = _selected;
    if (_locked || selected == null || _dirty || (!selected.enabled && _historyFull(data))) return;
    if (!selected.enabled && _automatic) {
      final confirmed = await showDatabaseFeatureDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text('databaseAutomation.enableAutomaticTitle'.tr()),
          content: Text('databaseAutomation.enableAutomaticNote'.tr()),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: Text('databaseAutomation.cancel'.tr()),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: Text('databaseAutomation.enableRule'.tr()),
            ),
          ],
        ),
      );
      if (!mounted || confirmed != true || _selected?.id != selected.id ||
          _selected?.revision != selected.revision || _dirty || _locked) return;
    }
    await _save(data, enabled: !selected.enabled, toggle: true);
  }

  Future<void> _run(_Prepared data) async {
    if (!_canRun(data)) return;
    final selected = _selected;
    final conditions = _conditionPayload();
    final actions = _actions.map((step) => step.json('set_checkbox')).toList();
    setState(() {
      _submitted = true;
      _busy = true;
    });
    try {
      final fresh = await _fresh(data, checkFields: true);
      if (!mounted || _cancelled) return;
      if (!fresh) {
        setState(() => _status = 'rejected');
        return;
      }
      setState(() => _dispatched = true);
      final LocalAutomationRunPB result;
      if (selected == null) {
        final definition = <String, Object>{
          'version': 2,
          'run_id': _runId,
          'scope': data.scope,
          'enabled': true,
          'trigger': 'manual',
          'condition_mode': _nativeMode,
          'condition': conditions.first,
          'action': actions.first,
          'additional_conditions': conditions.skip(1).toList(),
          'additional_actions': actions.skip(1).toList(),
        };
        result = (await DatabaseEventRunLocalAutomation(
          RunLocalAutomationPB(definitionJson: jsonEncode(definition)),
        ).send()).getOrThrow();
      } else {
        final request = <String, Object>{
          'scope': data.scope,
          'rule_id': selected.id,
          'revision': selected.revision,
          'run_id': _runId,
        };
        result = (await DatabaseEventRunSavedLocalAutomation(
          RunSavedLocalAutomationPB(requestJson: jsonEncode(request)),
        ).send()).getOrThrow();
      }
      if (!mounted || _cancelled) return;
      setState(() {
        _status = result.runId == _runId ? result.status : 'uncertain';
        _duplicate = result.duplicate;
      });
      try {
        final history = await _history(data.scope);
        if (mounted) setState(() => _newHistory = history);
      } catch (_) {
        if (mounted) setState(() => _historyUnavailable = true);
      }
    } catch (_) {
      if (mounted) setState(() => _status = _dispatched ? 'uncertain' : 'rejected');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String _statusText(String status) {
    const known = {
      'accepted', 'condition_not_met', 'no_change', 'denied', 'rejected',
      'uncertain', 'storage_error',
    };
    final key = known.contains(status) ? status : 'uncertain';
    return 'databaseAutomation.status.$key'.tr();
  }

  String _date(LocalAutomationRunPB entry) {
    if (entry.createdAt.toInt() <= 0) return 'databaseAutomation.unknownTime'.tr();
    try {
      final date = DateTime.fromMillisecondsSinceEpoch(
        entry.createdAt.toInt() * 1000, isUtc: true,
      ).toLocal();
      final locale = context.locale.toLanguageTag();
      if (context.locale.languageCode == 'fa') {
        final f = Jalali.fromDateTime(date).formatter;
        return '${f.yyyy}/${f.mm}/${f.dd}  ${DateFormat.Hm(locale).format(date)}';
      }
      return DateFormat.yMd(locale).add_Hm().format(date);
    } catch (_) {
      return 'databaseAutomation.unknownTime'.tr();
    }
  }

  Widget _steps(_Prepared data, {required bool condition}) {
    final steps = condition ? _conditions : _actions;
    bool matchesField(FieldPB field, _Step step) =>
        field.id == step.fieldId && field.fieldType == step.fieldType;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < steps.length; i++) ...[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: DropdownButtonFormField<String>(
                  key: ValueKey('$condition-$i-${steps[i].fieldId}'),
                  value: data.fields.any((field) => matchesField(field, steps[i]))
                      ? steps[i].fieldId : null,
                  isExpanded: true,
                  decoration: InputDecoration(
                    labelText: (condition ? 'databaseAutomation.conditionField' :
                        'databaseAutomation.actionField').tr(),
                    errorText: steps[i].fieldId != null &&
                            !data.fields.any((field) => matchesField(field, steps[i]))
                        ? 'databaseAutomation.missingProperty'.tr() : null,
                  ),
                  items: data.fields.map((field) => DropdownMenuItem(
                    value: field.id,
                    child: Text(field.name, overflow: TextOverflow.ellipsis),
                  )).toList(),
                  onChanged: _locked ? null : (id) => _changed(() {
                    final field = data.fields.where((field) => field.id == id).firstOrNull;
                    final isText = field?.fieldType == FieldType.RichText;
                    final isNumber = field?.fieldType == FieldType.Number;
                    if (steps[i].fieldId != id || steps[i].isText != isText || steps[i].isNumber != isNumber) {
                      steps[i] = _Step(id, true, isText: isText, isNumber: isNumber);
                    }
                  }),
                ),
              ),
              IconButton(
                tooltip: 'databaseAutomation.removeStep'.tr(),
                icon: const Icon(Icons.remove_circle_outline, size: 18),
                onPressed: _locked || steps.length <= 1
                    ? null : () => _changed(() => steps.removeAt(i)),
              ),
            ],
          ),
          if (steps[i].isNumber) ...[
            if (condition)
              DropdownButtonFormField<String>(
                key: ValueKey('comparison-$_draftId-$i-${steps[i].fieldId}'),
                value: steps[i].comparison,
                decoration: InputDecoration(labelText: 'databaseAutomation.numberComparison'.tr()),
                items: _Step.comparisons.map((value) => DropdownMenuItem(
                  value: value, child: Text('databaseAutomation.numberCompare.$value'.tr()),
                )).toList(),
                onChanged: _locked ? null : (value) => _changed(() {
                  steps[i] = _Step(steps[i].fieldId, true, isNumber: true,
                      text: steps[i].text, comparison: value ?? 'equal');
                }),
              ),
            TextFormField(
              key: ValueKey('number-$condition-$_draftId-$i-${steps[i].fieldId}'),
              initialValue: steps[i].text,
              enabled: !_locked,
              keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
              decoration: InputDecoration(
                labelText: 'databaseAutomation.numberValue'.tr(),
                errorText: _Step._validNumber(steps[i].text) ? null : 'databaseAutomation.numberLimit'.tr(),
              ),
              onChanged: (value) => _changed(() {
                steps[i] = _Step(steps[i].fieldId, true, isNumber: true,
                    text: _Step._normalizeNumber(value), comparison: steps[i].comparison);
              }),
            ),
          ] else if (!condition && steps[i].isText) ...[
            TextFormField(
              key: ValueKey('text-$_draftId-$i-${steps[i].fieldId}'),
              initialValue: steps[i].text,
              enabled: !_locked,
              maxLines: 3,
              decoration: InputDecoration(
                labelText: 'databaseAutomation.setText'.tr(),
                helperText: 'databaseAutomation.textLiteralNote'.tr(),
                helperMaxLines: 4,
                errorText: _Step._validText(steps[i].text) ? null : 'databaseAutomation.textLimit'.tr(),
              ),
              onChanged: (value) => _changed(() {
                steps[i] = _Step(steps[i].fieldId, true, isText: true, text: value);
              }),
            ),
          ] else
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: Text((steps[i].isText ? 'databaseAutomation.textIsEmpty' : 'databaseAutomation.checked').tr()),
              value: steps[i].checked,
              onChanged: _locked ? null : (value) => _changed(() {
                steps[i] = _Step(steps[i].fieldId, value, isText: steps[i].isText);
              }),
            ),
          const SizedBox(height: 4),
        ],
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: TextButton.icon(
            onPressed: _locked || steps.length >= 8 ? null :
                () => _changed(() => steps.add(const _Step(null, true))),
            icon: const Icon(Icons.add, size: 16),
            label: Text((condition ? 'databaseAutomation.addCondition' :
                'databaseAutomation.addAction').tr()),
          ),
        ),
      ],
    );
  }

  Widget _body(_Prepared data) {
    final history = _newHistory ?? data.history;
    final rules = _rules ?? data.rules;
    final colors = Theme.of(context).colorScheme;
    final selected = _selected;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('databaseAutomation.scopeNote'.tr()),
        const SizedBox(height: 12),
        Text('databaseAutomation.savedRules'.tr(), style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 4),
        DropdownButtonFormField<String>(
          key: ValueKey('saved-${selected?.id}-${selected?.revision}'),
          value: selected?.id ?? '',
          isExpanded: true,
          decoration: InputDecoration(labelText: 'databaseAutomation.savedRules'.tr()),
          items: [
            DropdownMenuItem(value: '', child: Text('databaseAutomation.newDraft'.tr())),
            ...rules.map((rule) => DropdownMenuItem(
              value: rule.id,
              child: Text('${rule.name} · ${(rule.enabled ?
                "databaseAutomation.enabled" : "databaseAutomation.disabled").tr()}',
                overflow: TextOverflow.ellipsis),
            )),
          ],
          onChanged: _locked ? null : (id) {
            final rule = rules.where((r) => r.id == id).firstOrNull;
            _changed(() => _select(rule));
          },
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _name,
          enabled: !_locked,
          maxLength: 80,
          decoration: InputDecoration(labelText: 'databaseAutomation.ruleName'.tr()),
          onChanged: (_) => _changed(() {}),
        ),
        if (selected != null)
          Text('databaseAutomation.revision'.tr(args: ['${selected.revision}'])),
        Text('databaseAutomation.trigger'.tr(), style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 6),
        DropdownButtonFormField<String>(
          key: ValueKey('trigger-$_triggerKind'),
          value: _triggerKind,
          isExpanded: true,
          items: [
            DropdownMenuItem(value: 'manual', child: Text('databaseAutomation.manual'.tr())),
            DropdownMenuItem(value: 'checkbox_changed', child: Text('databaseAutomation.checkboxChanged'.tr())),
            DropdownMenuItem(value: 'checkbox_toggled', child: Text('databaseAutomation.checkboxToggled'.tr())),
            DropdownMenuItem(value: 'text_changed', child: Text('databaseAutomation.textChanged'.tr())),
          ],
          onChanged: _locked ? null : (value) => _changed(() {
            final previousType = _triggerFieldType;
            _triggerKind = value ?? 'manual';
            if (previousType != _triggerFieldType) {
              _triggerStep = const _Step(null, true);
            }
          }),
        ),
        if (_automatic) ...[
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            key: ValueKey('trigger-field-$_triggerKind-${_triggerStep.fieldId}'),
            value: _triggerFields(data).any((field) => field.id == _triggerStep.fieldId)
                ? _triggerStep.fieldId : null,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: 'databaseAutomation.triggerProperty'.tr(),
              errorText: _triggerStep.fieldId != null &&
                      !_triggerFields(data).any((field) => field.id == _triggerStep.fieldId)
                  ? 'databaseAutomation.missingProperty'.tr() : null,
            ),
            items: _triggerFields(data).map((field) => DropdownMenuItem(
              value: field.id,
              child: Text(field.name, overflow: TextOverflow.ellipsis),
            )).toList(),
            onChanged: _locked ? null : (id) => _changed(() {
              _triggerStep = _Step(id, _triggerStep.checked);
            }),
          ),
          if (_triggerKind == 'checkbox_changed') SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: Text('databaseAutomation.triggerBecomesChecked'.tr()),
            value: _triggerStep.checked,
            onChanged: _locked ? null : (checked) => _changed(() {
              _triggerStep = _Step(_triggerStep.fieldId, checked);
            }),
          ),
          Text('databaseAutomation.foregroundNote'.tr(),
              style: TextStyle(color: colors.onSurfaceVariant)),
        ],
        const SizedBox(height: 12),
        if (data.fields.isEmpty)
          Text('databaseAutomation.noCheckbox'.tr()),
        Text('databaseAutomation.condition'.tr(), style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 6),
        DropdownButtonFormField<String>(
          key: ValueKey('mode-$_mode'),
          value: _mode,
          decoration: InputDecoration(labelText: 'databaseAutomation.conditionMode'.tr()),
          items: [
            DropdownMenuItem(value: 'all', child: Text('databaseAutomation.matchAll'.tr())),
            DropdownMenuItem(value: 'any', child: Text('databaseAutomation.matchAny'.tr())),
            DropdownMenuItem(value: 'always', child: Text('databaseAutomation.matchAlways'.tr())),
          ],
          onChanged: _locked ? null : (mode) => _changed(() {
            if (mode == 'always') {
              _conditions = [];
            } else if (_mode == 'always') {
              _conditions = [const _Step(null, true)];
            }
            _mode = mode ?? 'all';
          }),
        ),
        const SizedBox(height: 8),
        if (_mode == 'always')
          Text('databaseAutomation.alwaysNote'.tr(),
              style: TextStyle(color: colors.onSurfaceVariant))
        else
          _steps(data, condition: true),
        const Divider(),
        Text('databaseAutomation.action'.tr(), style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 6),
        _steps(data, condition: false),
        Text('databaseAutomation.stepLimit'.tr()),
        if (!_valid(data)) Text('databaseAutomation.invalidSteps'.tr(),
          style: TextStyle(color: colors.onSurfaceVariant)),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 4,
          children: [
            OutlinedButton(
              onPressed: !_locked && _valid(data) && _name.text.trim().isNotEmpty &&
                      (selected == null || _dirty)
                  ? () => _save(data, enabled: false, toggle: false) : null,
              child: Text('databaseAutomation.saveDraft'.tr()),
            ),
            if (selected != null)
              OutlinedButton(
                onPressed: !_locked && !_dirty && (selected.enabled || (_valid(data) && !_historyFull(data)))
                    ? () => _toggle(data) : null,
                child: Text((selected.enabled ? 'databaseAutomation.disableRule' :
                    'databaseAutomation.enableRule').tr()),
              ),
          ],
        ),
        if (selected != null && _dirty)
          Text('databaseAutomation.unsaved'.tr()),
        if (selected != null && !selected.enabled)
          Text((_automatic ? 'databaseAutomation.disabledAutomaticNote' :
              'databaseAutomation.disabledNote').tr()),
        if (_automatic && selected != null && selected.enabled && !_dirty)
          Text('databaseAutomation.automaticEnabled'.tr()),
        if (_notice != null) Text(_notice!.tr()),
        if (!_automatic) CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          value: _confirmed,
          title: Text('databaseAutomation.confirm'.tr()),
          onChanged: _locked || !_valid(data) ||
                  (selected != null && (!selected.enabled || _dirty))
              ? null : (value) => setState(() => _confirmed = value ?? false),
        ),
        if (_busy) ...[
          const LinearProgressIndicator(),
          const SizedBox(height: 8),
          Text((_saving ? 'databaseAutomation.saving' :
              _dispatched ? 'databaseAutomation.dispatched' :
              'databaseAutomation.preflight').tr()),
        ],
        if (_status != null) ...[
          const SizedBox(height: 8),
          Text(_statusText(_status!), style: TextStyle(color:
            ['accepted', 'no_change', 'condition_not_met'].contains(_status)
                ? colors.onSurface : colors.error)),
          if (_duplicate) Text('databaseAutomation.duplicate'.tr()),
        ],
        const Divider(),
        Text('databaseAutomation.history'.tr(), style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 6),
        if (_historyUnavailable) Text('databaseAutomation.historyError'.tr()),
        if (_historyFull(data)) Text('databaseAutomation.historyLimit'.tr(),
          style: TextStyle(color: colors.error)),
        if (history.isEmpty) Text('databaseAutomation.emptyHistory'.tr())
        else ...history.take(20).map((entry) {
          final sourceLabel = entry.sourceRuleId.isEmpty ? '' :
              '\n${'databaseAutomation.ruleRun'.tr(args: [
                entry.sourceRuleId,
                '${entry.sourceRuleRevision}',
              ])}';
          return ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(_statusText(entry.status)),
            subtitle: Text('${_date(entry)}$sourceLabel'),
            trailing: entry.runId.length >= 8 ? Text(entry.runId.substring(0, 8)) : null,
          );
        }),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final cannotCancel = _busy && (_saving || _dispatched);
    return PopScope(
      canPop: !cannotCancel,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) _cancelled = true;
      },
      child: FutureBuilder<_Prepared>(
        future: _prepared,
        builder: (context, snapshot) {
          final data = snapshot.data;
          return AlertDialog(
            scrollable: true,
            title: Text('databaseAutomation.title'.tr()),
            content: SizedBox(
              width: 460,
              child: snapshot.hasError ? Text('databaseAutomation.unavailable'.tr())
                  : data == null ? const Center(child: CircularProgressIndicator())
                  : _body(data),
            ),
            actions: [
              TextButton(
                onPressed: cannotCancel ? null : () {
                  _cancelled = true;
                  Navigator.pop(context);
                },
                child: Text((_submitted && !_busy ? 'databaseAutomation.close' :
                    'databaseAutomation.cancel').tr()),
              ),
              if (!_automatic) FilledButton(
                onPressed: data != null && _canRun(data) ? () => _run(data) : null,
                child: Text((_selected == null ? 'databaseAutomation.runOnce' :
                    'databaseAutomation.runSaved').tr()),
              ),
            ],
          );
        },
      ),
    );
  }
}
).stringMatch(value) == value &&
      value.replaceAll(RegExp(r'[^0-9]'), '').length <= 18;

  static bool _validText(String value) => utf8.encode(value).length <= 256 &&
      !value.runes.any((r) => (r < 32 && r != 9 && r != 10) || (r >= 127 && r <= 159));
}

class _Rule {
  const _Rule({
    required this.id,
    required this.revision,
    required this.name,
    required this.enabled,
    required this.mode,
    required this.triggerKind,
    required this.triggerStep,
    required this.conditions,
    required this.actions,
  });
  final String id;
  final int revision;
  final String name;
  final bool enabled;
  final String mode;
  final String triggerKind;
  final _Step? triggerStep;
  final List<_Step> conditions;
  final List<_Step> actions;

  factory _Rule.fromJson(Object? value, Map<String, String> scope) {
    final json = value as Map<String, dynamic>;
    final storedScope = json['scope'] as Map<String, dynamic>;
    if (json['schema_version'] != 1 ||
        storedScope.length != scope.length ||
        scope.entries.any((e) => storedScope[e.key] != e.value) ||
        !['all', 'any'].contains(json['condition_mode'])) {
      throw const FormatException();
    }
    final trigger = json['trigger'];
    _Step? triggerStep;
    var triggerKind = 'manual';
    if (trigger != 'manual') {
      final raw = trigger as Map<String, dynamic>;
      if (raw.length != 1) throw const FormatException();
      triggerKind = raw.keys.single;
      if (!['checkbox_changed', 'checkbox_toggled', 'text_changed'].contains(triggerKind)) {
        throw const FormatException();
      }
      final step = raw[triggerKind] as Map<String, dynamic>;
      final directed = triggerKind == 'checkbox_changed';
      if (step.length != (directed ? 2 : 1) || step['field_id'] is! String ||
          (directed && step['checked'] is! bool)) {
        throw const FormatException();
      }
      triggerStep = _Step(step['field_id'] as String, directed ? step['checked'] as bool : true);
    }
    final rawConditions = json['conditions'] as List;
    final always = rawConditions.length == 1 &&
        rawConditions.first is Map<String, dynamic> &&
        (rawConditions.first as Map<String, dynamic>).length == 1 &&
        rawConditions.first['kind'] == 'always';
    if (always && json['condition_mode'] != 'all') throw const FormatException();
    final conditions = always ? <_Step>[] : rawConditions
        .map((step) => _Step.fromJson(step, 'checkbox_equals')).toList();
    final actions = (json['actions'] as List)
        .map((step) => _Step.fromJson(step, 'set_checkbox')).toList();
    if ((!always && conditions.isEmpty) || actions.isEmpty || conditions.length > 8 ||
        actions.length > 8 || (json['revision'] as int) <= 0) {
      throw const FormatException();
    }
    return _Rule(
      id: json['rule_id'] as String,
      revision: json['revision'] as int,
      name: json['name'] as String,
      enabled: json['enabled'] as bool,
      mode: always ? 'always' : json['condition_mode'] as String,
      triggerKind: triggerKind,
      triggerStep: triggerStep,
      conditions: conditions,
      actions: actions,
    );
  }
}

class _Prepared {
  const _Prepared(this.scope, this.fields, this.history, this.rules);
  final Map<String, String> scope;
  final List<FieldPB> fields;
  final List<LocalAutomationRunPB> history;
  final List<_Rule> rules;
}

class LocalAutomationDialog extends StatefulWidget {
  const LocalAutomationDialog({
    super.key,
    required this.viewId,
    required this.rowId,
  });

  final String viewId;
  final String rowId;

  @override
  State<LocalAutomationDialog> createState() => _LocalAutomationDialogState();
}

class _LocalAutomationDialogState extends State<LocalAutomationDialog> {
  late final Future<_Prepared> _prepared = _prepare();
  final _name = TextEditingController();
  final _runId = const Uuid().v4();
  String _draftId = const Uuid().v4();
  _Rule? _selected;
  String _mode = 'all';
  String _triggerKind = 'manual';
  bool get _automatic => _triggerKind != 'manual';
  FieldType get _triggerFieldType => _triggerKind == 'text_changed' ? FieldType.RichText : FieldType.Checkbox;
  Iterable<FieldPB> _triggerFields(_Prepared data) => data.fields.where((field) => field.fieldType == _triggerFieldType);
  _Step _triggerStep = const _Step(null, true);
  List<_Step> _conditions = [const _Step(null, true)];
  List<_Step> _actions = [const _Step(null, true)];
  List<_Rule>? _rules;
  bool _confirmed = false;
  bool _submitted = false;
  bool _busy = false;
  bool _saving = false;
  bool _dispatched = false;
  bool _cancelled = false;
  bool _ruleStorageError = false;
  String? _notice;
  String? _status;
  bool _duplicate = false;
  List<LocalAutomationRunPB>? _newHistory;
  bool _historyUnavailable = false;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<List<LocalAutomationRunPB>> _history(Map<String, String> scope) async {
    final result = await DatabaseEventListLocalAutomationRuns(
      ListLocalAutomationRunsPB(scopeJson: jsonEncode(scope)),
    ).send();
    return result.getOrThrow().items.toList(growable: false);
  }

  Future<List<_Rule>> _loadRules(Map<String, String> scope) async {
    final result = (await DatabaseEventListLocalAutomationRules(
      ListLocalAutomationRunsPB(scopeJson: jsonEncode(scope)),
    ).send()).getOrThrow();
    return (jsonDecode(result.rulesJson) as List)
        .map((json) => _Rule.fromJson(json, scope)).toList(growable: false);
  }

  Future<_Prepared> _prepare() async {
    final user =
        (await UserBackendService.getCurrentUserProfile()).getOrThrow();
    if (user.userAuthType != AuthTypePB.Local ||
        user.workspaceType != WorkspaceTypePB.LocalW) {
      throw StateError('local automation unavailable');
    }
    final workspace =
        (await UserBackendService.getCurrentWorkspace()).getOrThrow();
    final databaseId = (await DatabaseViewBackendService(viewId: widget.viewId)
            .getDatabaseId()).getOrThrow();
    final scope = <String, String>{
      'owner_id': user.id.toString(),
      'workspace_id': workspace.id,
      'database_id': databaseId,
      'view_id': widget.viewId,
      'row_id': widget.rowId,
    };
    final history = await _history(scope);
    final rules = await _loadRules(scope);
    final fields = (await BulkCellService.editableFields(widget.viewId))
        .where((field) => field.fieldType == FieldType.Checkbox || field.fieldType == FieldType.RichText || field.fieldType == FieldType.Number)
        .toList(growable: false);
    return _Prepared(scope, fields, history, rules);
  }

  bool get _locked => _busy || _submitted || _ruleStorageError;

  bool _sameSteps(List<_Step> a, List<_Step> b) =>
      a.length == b.length && List.generate(a.length, (i) =>
        a[i].fieldId == b[i].fieldId && a[i].checked == b[i].checked &&
            a[i].isText == b[i].isText && a[i].isNumber == b[i].isNumber &&
            a[i].comparison == b[i].comparison && a[i].text == b[i].text,
      ).every((value) => value);

  bool get _dirty {
    final rule = _selected;
    return rule != null && (_name.text.trim() != rule.name ||
        _mode != rule.mode || _triggerKind != rule.triggerKind ||
        (_automatic && (_triggerStep.fieldId != rule.triggerStep?.fieldId ||
            (_triggerKind == 'checkbox_changed' && _triggerStep.checked != rule.triggerStep?.checked))) ||
        !_sameSteps(_conditions, rule.conditions) ||
        !_sameSteps(_actions, rule.actions));
  }

  bool _valid(_Prepared data) {
    bool validList(List<_Step> steps) {
      final ids = steps.map((step) => step.fieldId).toList();
      return ids.isNotEmpty && ids.length <= 8 && ids.toSet().length == ids.length &&
          steps.every((step) => data.fields.any((field) =>
              field.id == step.fieldId && field.fieldType == step.fieldType) &&
              (!step.isText || _Step._validText(step.text)) &&
              (!step.isNumber || _Step._validNumber(step.text)));
    }
    return (_mode == 'always' ? _conditions.isEmpty : validList(_conditions)) && validList(_actions) &&
        (!_automatic || _triggerFields(data).any((field) => field.id == _triggerStep.fieldId));
  }

  void _select(_Rule? rule) {
    _selected = rule;
    _draftId = rule?.id ?? const Uuid().v4();
    _name.text = rule?.name ?? '';
    _mode = rule?.mode ?? 'all';
    _triggerKind = rule?.triggerKind ?? 'manual';
    _triggerStep = rule?.triggerStep ?? const _Step(null, true);
    _conditions = rule?.conditions.toList() ?? [const _Step(null, true)];
    _actions = rule?.actions.toList() ?? [const _Step(null, true)];
    _confirmed = false;
    _notice = null;
  }

  void _changed(VoidCallback update) => setState(() {
    update();
    _confirmed = false;
    _notice = null;
  });

  List<Map<String, Object>> _conditionPayload() => _mode == 'always'
      ? [<String, Object>{'kind': 'always'}]
      : _conditions.map((step) => step.json('checkbox_equals')).toList();

  String get _nativeMode => _mode == 'always' ? 'all' : _mode;

  bool _historyFull(_Prepared data) => (_newHistory ?? data.history).length >= 500;

  bool _canRun(_Prepared data) => !_locked && !_historyFull(data) && !_automatic && _confirmed && _valid(data) &&
      (_selected == null || (_selected!.enabled && !_dirty));

  Future<bool> _fresh(_Prepared data, {required bool checkFields}) async {
    final currentUser =
        (await UserBackendService.getCurrentUserProfile()).getOrThrow();
    final currentWorkspace =
        (await UserBackendService.getCurrentWorkspace()).getOrThrow();
    if (currentUser.id.toString() != data.scope['owner_id'] ||
        currentUser.userAuthType != AuthTypePB.Local ||
        currentUser.workspaceType != WorkspaceTypePB.LocalW ||
        currentWorkspace.id != data.scope['workspace_id']) return false;
    if (!checkFields) return true;
    final fresh = await BulkCellService.editableFields(widget.viewId);
    bool sameField(String? id, FieldType expected) {
      final before = data.fields.where((field) => field.id == id).firstOrNull;
      final now = fresh.where((field) => field.id == id).firstOrNull;
      return before != null && now != null &&
          before.fieldType == expected && now.fieldType == expected && now.name == before.name;
    }
    return [..._conditions, ..._actions].every((step) => sameField(step.fieldId, step.fieldType)) &&
        (!_automatic || sameField(_triggerStep.fieldId, _triggerFieldType));
  }

  Future<void> _save(_Prepared data, {required bool enabled, required bool toggle}) async {
    if (_locked) return;
    if (toggle && (_selected == null || _dirty)) return;
    if ((!toggle || enabled) && (!_valid(data) || _name.text.trim().isEmpty)) return;
    final revision = _selected?.revision ?? 0;
    final ruleId = _draftId;
    final payload = <String, Object>{
      'schema_version': 1,
      'rule_id': ruleId,
      'revision': revision,
      'scope': data.scope,
      'name': _name.text.trim(),
      'enabled': enabled,
      'trigger': _automatic
          ? {_triggerKind: {'field_id': _triggerStep.fieldId!,
              if (_triggerKind == 'checkbox_changed') 'checked': _triggerStep.checked}}
          : 'manual',
      'condition_mode': _nativeMode,
      'conditions': _conditionPayload(),
      'actions': _actions.map((step) => step.json('set_checkbox')).toList(),
    };
    setState(() {
      _busy = true;
      _saving = true;
      _notice = null;
      _confirmed = false;
    });
    try {
      if (!await _fresh(data, checkFields: enabled || !toggle)) {
        if (mounted) setState(() => _notice = 'databaseAutomation.ruleRejected');
        return;
      }
      if (!mounted || _cancelled) return;
      final result = (await DatabaseEventSaveLocalAutomationRule(
        SaveLocalAutomationRulePB(ruleJson: jsonEncode(payload)),
      ).send()).getOrThrow();
      final rule = _Rule.fromJson(jsonDecode(result.ruleJson), data.scope);
      if (rule.id != ruleId || rule.enabled != enabled ||
          rule.revision < revision || rule.revision > revision + 1) {
        throw const FormatException();
      }
      final updated = await _loadRules(data.scope);
      if (!mounted || _cancelled) return;
      final current = updated.where((item) => item.id == ruleId).firstOrNull;
      if (current == null || current.revision != rule.revision) {
        throw const FormatException();
      }
      setState(() {
        _rules = updated;
        _select(current);
        _notice = 'databaseAutomation.ruleSaved';
      });
    } catch (_) {
      if (mounted) setState(() {
        _ruleStorageError = true;
        _notice = 'databaseAutomation.ruleSaveUnknown';
      });
    } finally {
      if (mounted) setState(() {
        _busy = false;
        _saving = false;
      });
    }
  }

  Future<void> _toggle(_Prepared data) async {
    final selected = _selected;
    if (_locked || selected == null || _dirty || (!selected.enabled && _historyFull(data))) return;
    if (!selected.enabled && _automatic) {
      final confirmed = await showDatabaseFeatureDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text('databaseAutomation.enableAutomaticTitle'.tr()),
          content: Text('databaseAutomation.enableAutomaticNote'.tr()),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: Text('databaseAutomation.cancel'.tr()),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: Text('databaseAutomation.enableRule'.tr()),
            ),
          ],
        ),
      );
      if (!mounted || confirmed != true || _selected?.id != selected.id ||
          _selected?.revision != selected.revision || _dirty || _locked) return;
    }
    await _save(data, enabled: !selected.enabled, toggle: true);
  }

  Future<void> _run(_Prepared data) async {
    if (!_canRun(data)) return;
    final selected = _selected;
    final conditions = _conditionPayload();
    final actions = _actions.map((step) => step.json('set_checkbox')).toList();
    setState(() {
      _submitted = true;
      _busy = true;
    });
    try {
      final fresh = await _fresh(data, checkFields: true);
      if (!mounted || _cancelled) return;
      if (!fresh) {
        setState(() => _status = 'rejected');
        return;
      }
      setState(() => _dispatched = true);
      final LocalAutomationRunPB result;
      if (selected == null) {
        final definition = <String, Object>{
          'version': 2,
          'run_id': _runId,
          'scope': data.scope,
          'enabled': true,
          'trigger': 'manual',
          'condition_mode': _nativeMode,
          'condition': conditions.first,
          'action': actions.first,
          'additional_conditions': conditions.skip(1).toList(),
          'additional_actions': actions.skip(1).toList(),
        };
        result = (await DatabaseEventRunLocalAutomation(
          RunLocalAutomationPB(definitionJson: jsonEncode(definition)),
        ).send()).getOrThrow();
      } else {
        final request = <String, Object>{
          'scope': data.scope,
          'rule_id': selected.id,
          'revision': selected.revision,
          'run_id': _runId,
        };
        result = (await DatabaseEventRunSavedLocalAutomation(
          RunSavedLocalAutomationPB(requestJson: jsonEncode(request)),
        ).send()).getOrThrow();
      }
      if (!mounted || _cancelled) return;
      setState(() {
        _status = result.runId == _runId ? result.status : 'uncertain';
        _duplicate = result.duplicate;
      });
      try {
        final history = await _history(data.scope);
        if (mounted) setState(() => _newHistory = history);
      } catch (_) {
        if (mounted) setState(() => _historyUnavailable = true);
      }
    } catch (_) {
      if (mounted) setState(() => _status = _dispatched ? 'uncertain' : 'rejected');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String _statusText(String status) {
    const known = {
      'accepted', 'condition_not_met', 'no_change', 'denied', 'rejected',
      'uncertain', 'storage_error',
    };
    final key = known.contains(status) ? status : 'uncertain';
    return 'databaseAutomation.status.$key'.tr();
  }

  String _date(LocalAutomationRunPB entry) {
    if (entry.createdAt.toInt() <= 0) return 'databaseAutomation.unknownTime'.tr();
    try {
      final date = DateTime.fromMillisecondsSinceEpoch(
        entry.createdAt.toInt() * 1000, isUtc: true,
      ).toLocal();
      final locale = context.locale.toLanguageTag();
      if (context.locale.languageCode == 'fa') {
        final f = Jalali.fromDateTime(date).formatter;
        return '${f.yyyy}/${f.mm}/${f.dd}  ${DateFormat.Hm(locale).format(date)}';
      }
      return DateFormat.yMd(locale).add_Hm().format(date);
    } catch (_) {
      return 'databaseAutomation.unknownTime'.tr();
    }
  }

  Widget _steps(_Prepared data, {required bool condition}) {
    final steps = condition ? _conditions : _actions;
    bool matchesField(FieldPB field, _Step step) =>
        field.id == step.fieldId && field.fieldType == step.fieldType;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < steps.length; i++) ...[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: DropdownButtonFormField<String>(
                  key: ValueKey('$condition-$i-${steps[i].fieldId}'),
                  value: data.fields.any((field) => matchesField(field, steps[i]))
                      ? steps[i].fieldId : null,
                  isExpanded: true,
                  decoration: InputDecoration(
                    labelText: (condition ? 'databaseAutomation.conditionField' :
                        'databaseAutomation.actionField').tr(),
                    errorText: steps[i].fieldId != null &&
                            !data.fields.any((field) => matchesField(field, steps[i]))
                        ? 'databaseAutomation.missingProperty'.tr() : null,
                  ),
                  items: data.fields.map((field) => DropdownMenuItem(
                    value: field.id,
                    child: Text(field.name, overflow: TextOverflow.ellipsis),
                  )).toList(),
                  onChanged: _locked ? null : (id) => _changed(() {
                    final field = data.fields.where((field) => field.id == id).firstOrNull;
                    final isText = field?.fieldType == FieldType.RichText;
                    final isNumber = field?.fieldType == FieldType.Number;
                    if (steps[i].fieldId != id || steps[i].isText != isText || steps[i].isNumber != isNumber) {
                      steps[i] = _Step(id, true, isText: isText, isNumber: isNumber);
                    }
                  }),
                ),
              ),
              IconButton(
                tooltip: 'databaseAutomation.removeStep'.tr(),
                icon: const Icon(Icons.remove_circle_outline, size: 18),
                onPressed: _locked || steps.length <= 1
                    ? null : () => _changed(() => steps.removeAt(i)),
              ),
            ],
          ),
          if (steps[i].isNumber) ...[
            if (condition)
              DropdownButtonFormField<String>(
                key: ValueKey('comparison-$_draftId-$i-${steps[i].fieldId}'),
                value: steps[i].comparison,
                decoration: InputDecoration(labelText: 'databaseAutomation.numberComparison'.tr()),
                items: _Step.comparisons.map((value) => DropdownMenuItem(
                  value: value, child: Text('databaseAutomation.numberCompare.$value'.tr()),
                )).toList(),
                onChanged: _locked ? null : (value) => _changed(() {
                  steps[i] = _Step(steps[i].fieldId, true, isNumber: true,
                      text: steps[i].text, comparison: value ?? 'equal');
                }),
              ),
            TextFormField(
              key: ValueKey('number-$condition-$_draftId-$i-${steps[i].fieldId}'),
              initialValue: steps[i].text,
              enabled: !_locked,
              keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
              decoration: InputDecoration(
                labelText: 'databaseAutomation.numberValue'.tr(),
                errorText: _Step._validNumber(steps[i].text) ? null : 'databaseAutomation.numberLimit'.tr(),
              ),
              onChanged: (value) => _changed(() {
                steps[i] = _Step(steps[i].fieldId, true, isNumber: true,
                    text: _Step._normalizeNumber(value), comparison: steps[i].comparison);
              }),
            ),
          ] else if (!condition && steps[i].isText) ...[
            TextFormField(
              key: ValueKey('text-$_draftId-$i-${steps[i].fieldId}'),
              initialValue: steps[i].text,
              enabled: !_locked,
              maxLines: 3,
              decoration: InputDecoration(
                labelText: 'databaseAutomation.setText'.tr(),
                helperText: 'databaseAutomation.textLiteralNote'.tr(),
                helperMaxLines: 4,
                errorText: _Step._validText(steps[i].text) ? null : 'databaseAutomation.textLimit'.tr(),
              ),
              onChanged: (value) => _changed(() {
                steps[i] = _Step(steps[i].fieldId, true, isText: true, text: value);
              }),
            ),
          ] else
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: Text((steps[i].isText ? 'databaseAutomation.textIsEmpty' : 'databaseAutomation.checked').tr()),
              value: steps[i].checked,
              onChanged: _locked ? null : (value) => _changed(() {
                steps[i] = _Step(steps[i].fieldId, value, isText: steps[i].isText);
              }),
            ),
          const SizedBox(height: 4),
        ],
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: TextButton.icon(
            onPressed: _locked || steps.length >= 8 ? null :
                () => _changed(() => steps.add(const _Step(null, true))),
            icon: const Icon(Icons.add, size: 16),
            label: Text((condition ? 'databaseAutomation.addCondition' :
                'databaseAutomation.addAction').tr()),
          ),
        ),
      ],
    );
  }

  Widget _body(_Prepared data) {
    final history = _newHistory ?? data.history;
    final rules = _rules ?? data.rules;
    final colors = Theme.of(context).colorScheme;
    final selected = _selected;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('databaseAutomation.scopeNote'.tr()),
        const SizedBox(height: 12),
        Text('databaseAutomation.savedRules'.tr(), style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 4),
        DropdownButtonFormField<String>(
          key: ValueKey('saved-${selected?.id}-${selected?.revision}'),
          value: selected?.id ?? '',
          isExpanded: true,
          decoration: InputDecoration(labelText: 'databaseAutomation.savedRules'.tr()),
          items: [
            DropdownMenuItem(value: '', child: Text('databaseAutomation.newDraft'.tr())),
            ...rules.map((rule) => DropdownMenuItem(
              value: rule.id,
              child: Text('${rule.name} · ${(rule.enabled ?
                "databaseAutomation.enabled" : "databaseAutomation.disabled").tr()}',
                overflow: TextOverflow.ellipsis),
            )),
          ],
          onChanged: _locked ? null : (id) {
            final rule = rules.where((r) => r.id == id).firstOrNull;
            _changed(() => _select(rule));
          },
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _name,
          enabled: !_locked,
          maxLength: 80,
          decoration: InputDecoration(labelText: 'databaseAutomation.ruleName'.tr()),
          onChanged: (_) => _changed(() {}),
        ),
        if (selected != null)
          Text('databaseAutomation.revision'.tr(args: ['${selected.revision}'])),
        Text('databaseAutomation.trigger'.tr(), style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 6),
        DropdownButtonFormField<String>(
          key: ValueKey('trigger-$_triggerKind'),
          value: _triggerKind,
          isExpanded: true,
          items: [
            DropdownMenuItem(value: 'manual', child: Text('databaseAutomation.manual'.tr())),
            DropdownMenuItem(value: 'checkbox_changed', child: Text('databaseAutomation.checkboxChanged'.tr())),
            DropdownMenuItem(value: 'checkbox_toggled', child: Text('databaseAutomation.checkboxToggled'.tr())),
            DropdownMenuItem(value: 'text_changed', child: Text('databaseAutomation.textChanged'.tr())),
          ],
          onChanged: _locked ? null : (value) => _changed(() {
            final previousType = _triggerFieldType;
            _triggerKind = value ?? 'manual';
            if (previousType != _triggerFieldType) {
              _triggerStep = const _Step(null, true);
            }
          }),
        ),
        if (_automatic) ...[
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            key: ValueKey('trigger-field-$_triggerKind-${_triggerStep.fieldId}'),
            value: _triggerFields(data).any((field) => field.id == _triggerStep.fieldId)
                ? _triggerStep.fieldId : null,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: 'databaseAutomation.triggerProperty'.tr(),
              errorText: _triggerStep.fieldId != null &&
                      !_triggerFields(data).any((field) => field.id == _triggerStep.fieldId)
                  ? 'databaseAutomation.missingProperty'.tr() : null,
            ),
            items: _triggerFields(data).map((field) => DropdownMenuItem(
              value: field.id,
              child: Text(field.name, overflow: TextOverflow.ellipsis),
            )).toList(),
            onChanged: _locked ? null : (id) => _changed(() {
              _triggerStep = _Step(id, _triggerStep.checked);
            }),
          ),
          if (_triggerKind == 'checkbox_changed') SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: Text('databaseAutomation.triggerBecomesChecked'.tr()),
            value: _triggerStep.checked,
            onChanged: _locked ? null : (checked) => _changed(() {
              _triggerStep = _Step(_triggerStep.fieldId, checked);
            }),
          ),
          Text('databaseAutomation.foregroundNote'.tr(),
              style: TextStyle(color: colors.onSurfaceVariant)),
        ],
        const SizedBox(height: 12),
        if (data.fields.isEmpty)
          Text('databaseAutomation.noCheckbox'.tr()),
        Text('databaseAutomation.condition'.tr(), style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 6),
        DropdownButtonFormField<String>(
          key: ValueKey('mode-$_mode'),
          value: _mode,
          decoration: InputDecoration(labelText: 'databaseAutomation.conditionMode'.tr()),
          items: [
            DropdownMenuItem(value: 'all', child: Text('databaseAutomation.matchAll'.tr())),
            DropdownMenuItem(value: 'any', child: Text('databaseAutomation.matchAny'.tr())),
            DropdownMenuItem(value: 'always', child: Text('databaseAutomation.matchAlways'.tr())),
          ],
          onChanged: _locked ? null : (mode) => _changed(() {
            if (mode == 'always') {
              _conditions = [];
            } else if (_mode == 'always') {
              _conditions = [const _Step(null, true)];
            }
            _mode = mode ?? 'all';
          }),
        ),
        const SizedBox(height: 8),
        if (_mode == 'always')
          Text('databaseAutomation.alwaysNote'.tr(),
              style: TextStyle(color: colors.onSurfaceVariant))
        else
          _steps(data, condition: true),
        const Divider(),
        Text('databaseAutomation.action'.tr(), style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 6),
        _steps(data, condition: false),
        Text('databaseAutomation.stepLimit'.tr()),
        if (!_valid(data)) Text('databaseAutomation.invalidSteps'.tr(),
          style: TextStyle(color: colors.onSurfaceVariant)),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 4,
          children: [
            OutlinedButton(
              onPressed: !_locked && _valid(data) && _name.text.trim().isNotEmpty &&
                      (selected == null || _dirty)
                  ? () => _save(data, enabled: false, toggle: false) : null,
              child: Text('databaseAutomation.saveDraft'.tr()),
            ),
            if (selected != null)
              OutlinedButton(
                onPressed: !_locked && !_dirty && (selected.enabled || (_valid(data) && !_historyFull(data)))
                    ? () => _toggle(data) : null,
                child: Text((selected.enabled ? 'databaseAutomation.disableRule' :
                    'databaseAutomation.enableRule').tr()),
              ),
          ],
        ),
        if (selected != null && _dirty)
          Text('databaseAutomation.unsaved'.tr()),
        if (selected != null && !selected.enabled)
          Text((_automatic ? 'databaseAutomation.disabledAutomaticNote' :
              'databaseAutomation.disabledNote').tr()),
        if (_automatic && selected != null && selected.enabled && !_dirty)
          Text('databaseAutomation.automaticEnabled'.tr()),
        if (_notice != null) Text(_notice!.tr()),
        if (!_automatic) CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          value: _confirmed,
          title: Text('databaseAutomation.confirm'.tr()),
          onChanged: _locked || !_valid(data) ||
                  (selected != null && (!selected.enabled || _dirty))
              ? null : (value) => setState(() => _confirmed = value ?? false),
        ),
        if (_busy) ...[
          const LinearProgressIndicator(),
          const SizedBox(height: 8),
          Text((_saving ? 'databaseAutomation.saving' :
              _dispatched ? 'databaseAutomation.dispatched' :
              'databaseAutomation.preflight').tr()),
        ],
        if (_status != null) ...[
          const SizedBox(height: 8),
          Text(_statusText(_status!), style: TextStyle(color:
            ['accepted', 'no_change', 'condition_not_met'].contains(_status)
                ? colors.onSurface : colors.error)),
          if (_duplicate) Text('databaseAutomation.duplicate'.tr()),
        ],
        const Divider(),
        Text('databaseAutomation.history'.tr(), style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 6),
        if (_historyUnavailable) Text('databaseAutomation.historyError'.tr()),
        if (_historyFull(data)) Text('databaseAutomation.historyLimit'.tr(),
          style: TextStyle(color: colors.error)),
        if (history.isEmpty) Text('databaseAutomation.emptyHistory'.tr())
        else ...history.take(20).map((entry) {
          final sourceLabel = entry.sourceRuleId.isEmpty ? '' :
              '\n${'databaseAutomation.ruleRun'.tr(args: [
                entry.sourceRuleId,
                '${entry.sourceRuleRevision}',
              ])}';
          return ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(_statusText(entry.status)),
            subtitle: Text('${_date(entry)}$sourceLabel'),
            trailing: entry.runId.length >= 8 ? Text(entry.runId.substring(0, 8)) : null,
          );
        }),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final cannotCancel = _busy && (_saving || _dispatched);
    return PopScope(
      canPop: !cannotCancel,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) _cancelled = true;
      },
      child: FutureBuilder<_Prepared>(
        future: _prepared,
        builder: (context, snapshot) {
          final data = snapshot.data;
          return AlertDialog(
            scrollable: true,
            title: Text('databaseAutomation.title'.tr()),
            content: SizedBox(
              width: 460,
              child: snapshot.hasError ? Text('databaseAutomation.unavailable'.tr())
                  : data == null ? const Center(child: CircularProgressIndicator())
                  : _body(data),
            ),
            actions: [
              TextButton(
                onPressed: cannotCancel ? null : () {
                  _cancelled = true;
                  Navigator.pop(context);
                },
                child: Text((_submitted && !_busy ? 'databaseAutomation.close' :
                    'databaseAutomation.cancel').tr()),
              ),
              if (!_automatic) FilledButton(
                onPressed: data != null && _canRun(data) ? () => _run(data) : null,
                child: Text((_selected == null ? 'databaseAutomation.runOnce' :
                    'databaseAutomation.runSaved').tr()),
              ),
            ],
          );
        },
      ),
    );
  }
}
