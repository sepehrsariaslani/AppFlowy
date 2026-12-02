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
/// This UI exposes only the supported manual, one-row checkbox operation.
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

class _Prepared {
  const _Prepared(this.scope, this.fields, this.history);
  final Map<String, String> scope;
  final List<FieldPB> fields;
  final List<LocalAutomationRunPB> history;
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
  final _runId = const Uuid().v4();
  String? _conditionId;
  String? _actionId;
  bool _expected = true;
  bool _desired = true;
  bool _confirmed = false;
  bool _submitted = false;
  bool _running = false;
  bool _dispatched = false;
  String? _status;
  bool _duplicate = false;
  List<LocalAutomationRunPB>? _newHistory;
  bool _historyUnavailable = false;

  Future<List<LocalAutomationRunPB>> _history(Map<String, String> scope) async {
    final result = await DatabaseEventListLocalAutomationRuns(
      ListLocalAutomationRunsPB(scopeJson: jsonEncode(scope)),
    ).send();
    return result.getOrThrow().items.toList(growable: false);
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
            .getDatabaseId())
        .getOrThrow();
    final scope = <String, String>{
      'owner_id': user.id.toString(),
      'workspace_id': workspace.id,
      'database_id': databaseId,
      'view_id': widget.viewId,
      'row_id': widget.rowId,
    };
    // This reads the native access gate before displaying the builder.
    final history = await _history(scope);
    final fields = (await BulkCellService.editableFields(widget.viewId))
        .where((field) => field.fieldType == FieldType.Checkbox)
        .toList(growable: false);
    return _Prepared(scope, fields, history);
  }

  Future<void> _run(_Prepared prepared) async {
    if (_submitted || !_confirmed ||
        _conditionId == null || _actionId == null) return;
    final conditionId = _conditionId!;
    final actionId = _actionId!;
    final expected = _expected;
    final desired = _desired;
    setState(() {
      _submitted = true;
      _running = true;
    });

    try {
      // Re-read local scope and current property names before dispatch;
      // the native handler independently checks the live session and folder.
      final currentUser =
          (await UserBackendService.getCurrentUserProfile()).getOrThrow();
      final currentWorkspace =
          (await UserBackendService.getCurrentWorkspace()).getOrThrow();
      final fresh = await BulkCellService.editableFields(widget.viewId);
      bool sameField(String id) {
        final before = prepared.fields.where((field) => field.id == id).firstOrNull;
        final now = fresh.where((field) => field.id == id).firstOrNull;
        return before != null && now != null &&
            now.fieldType == FieldType.Checkbox && now.name == before.name;
      }

      if (!mounted) return; // Closing during preflight cancels before dispatch.
      if (currentUser.id.toString() != prepared.scope['owner_id'] ||
          currentUser.userAuthType != AuthTypePB.Local ||
          currentUser.workspaceType != WorkspaceTypePB.LocalW ||
          currentWorkspace.id != prepared.scope['workspace_id'] ||
          !sameField(conditionId) || !sameField(actionId)) {
        setState(() => _status = 'rejected');
        return;
      }

      final definition = <String, Object>{
        'version': 1,
        'run_id': _runId,
        'scope': prepared.scope,
        'enabled': true, // A fresh, explicit one-shot confirmation only.
        'trigger': 'manual',
        'condition': {
          'kind': 'checkbox_equals',
          'field_id': conditionId,
          'checked': expected,
        },
        'action': {
          'kind': 'set_checkbox',
          'field_id': actionId,
          'checked': desired,
        },
      };
      setState(() => _dispatched = true);
      final result = (await DatabaseEventRunLocalAutomation(
        RunLocalAutomationPB(definitionJson: jsonEncode(definition)),
      ).send()).getOrThrow();
      if (!mounted) return;
      setState(() {
        _status = result.runId == _runId ? result.status : 'uncertain';
        _duplicate = result.duplicate;
      });
      try {
        final history = await _history(prepared.scope);
        if (mounted) setState(() => _newHistory = history);
      } catch (_) {
        if (mounted) setState(() => _historyUnavailable = true);
      }
    } catch (_) {
      if (mounted) {
        setState(() => _status = _dispatched ? 'uncertain' : 'rejected');
      }
    } finally {
      if (mounted) setState(() => _running = false);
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
        final jalali = Jalali.fromDateTime(date);
        final f = jalali.formatter;
        return '${f.yyyy}/${f.mm}/${f.dd}  ${DateFormat.Hm(locale).format(date)}';
      }
      return DateFormat.yMd(locale).add_Hm().format(date);
    } catch (_) {
      return 'databaseAutomation.unknownTime'.tr();
    }
  }

  Widget _fieldPicker({
    required List<FieldPB> fields,
    required String label,
    required String? selected,
    required ValueChanged<String?> onChanged,
  }) {
    return DropdownButtonFormField<String>(
      value: selected,
      isExpanded: true,
      decoration: InputDecoration(labelText: label),
      items: fields.map((field) => DropdownMenuItem(
        value: field.id,
        child: Text(field.name, overflow: TextOverflow.ellipsis),
      )).toList(),
      onChanged: _submitted ? null : onChanged,
    );
  }

  Widget _body(_Prepared data) {
    final history = _newHistory ?? data.history;
    final colors = Theme.of(context).colorScheme;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('databaseAutomation.scopeNote'.tr()),
        const SizedBox(height: 12),
        Text('databaseAutomation.trigger'.tr(),
            style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 4),
        Text('databaseAutomation.manual'.tr()),
        if (data.fields.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Text('databaseAutomation.noCheckbox'.tr()),
          )
        else ...[
          const SizedBox(height: 12),
          Text('databaseAutomation.condition'.tr(),
              style: Theme.of(context).textTheme.titleSmall),
          const SizedBox(height: 6),
          _fieldPicker(
            fields: data.fields,
            label: 'databaseAutomation.conditionField'.tr(),
            selected: _conditionId,
            onChanged: (id) => setState(() {
              _conditionId = id;
              _confirmed = false;
            }),
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: _expected,
            title: Text('databaseAutomation.checked'.tr()),
            onChanged: _submitted ? null : (value) => setState(() {
              _expected = value;
              _confirmed = false;
            }),
          ),
          const Divider(),
          Text('databaseAutomation.action'.tr(),
              style: Theme.of(context).textTheme.titleSmall),
          const SizedBox(height: 6),
          _fieldPicker(
            fields: data.fields,
            label: 'databaseAutomation.actionField'.tr(),
            selected: _actionId,
            onChanged: (id) => setState(() {
              _actionId = id;
              _confirmed = false;
            }),
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: Text('databaseAutomation.checked'.tr()),
            value: _desired,
            onChanged: _submitted ? null : (value) => setState(() {
              _desired = value;
              _confirmed = false;
            }),
          ),
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            value: _confirmed,
            title: Text('databaseAutomation.confirm'.tr()),
            onChanged: _submitted ? null : (value) => setState(() {
              _confirmed = value ?? false;
            }),
          ),
        ],
        if (_running) ...[
          const LinearProgressIndicator(),
          const SizedBox(height: 8),
          Text((_dispatched ? 'databaseAutomation.dispatched' :
              'databaseAutomation.preflight').tr()),
        ],
        if (_status != null) ...[
          const SizedBox(height: 8),
          Text(_statusText(_status!), style: TextStyle(color:
            _status == 'accepted' || _status == 'no_change' ||
                _status == 'condition_not_met'
              ? colors.onSurface : colors.error)),
          if (_duplicate) Text('databaseAutomation.duplicate'.tr()),
        ],
        const Divider(),
        Text('databaseAutomation.history'.tr(),
            style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 6),
        if (_historyUnavailable) Text('databaseAutomation.historyError'.tr()),
        if (history.isEmpty)
          Text('databaseAutomation.emptyHistory'.tr())
        else
          ...history.take(20).map((entry) => ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(_statusText(entry.status)),
            subtitle: Text(_date(entry)),
            trailing: entry.runId.length >= 8
                ? Text(entry.runId.substring(0, 8)) : null,
          )),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: !(_running && _dispatched),
      child: FutureBuilder<_Prepared>(
        future: _prepared,
        builder: (context, snapshot) {
          final data = snapshot.data;
          final ready = data != null && !_submitted && _confirmed &&
              _conditionId != null && _actionId != null;
          return AlertDialog(
            scrollable: true,
            title: Text('databaseAutomation.title'.tr()),
            content: SizedBox(
              width: 440,
              child: snapshot.hasError
                  ? Text('databaseAutomation.unavailable'.tr())
                  : data == null
                      ? const Center(child: CircularProgressIndicator())
                      : _body(data),
            ),
            actions: [
              TextButton(
                onPressed: _running && _dispatched
                    ? null : () => Navigator.pop(context),
                child: Text((_submitted && !_running
                    ? 'databaseAutomation.close' : 'databaseAutomation.cancel').tr()),
              ),
              FilledButton(
                onPressed: ready ? () => _run(data!) : null,
                child: Text('databaseAutomation.runOnce'.tr()),
              ),
            ],
          );
        },
      ),
    );
  }
}
