import 'package:appflowy/plugins/ai_chat/application/local_agent_connections.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:appflowy/plugins/ai_chat/presentation/local_agent_device_oauth_dialog.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:nanoid/nanoid.dart';

class LocalAgentConnectionDraft {
  const LocalAgentConnectionDraft(this.entries, this.selected);
  final List<LocalAgentConnection> entries;
  final List<LocalAgentConnectionSelection> selected;
}

class LocalAgentConnectionsDialog extends StatefulWidget {
  const LocalAgentConnectionsDialog({
    super.key, required this.initial, required this.stillValid,
  });
  final List<LocalAgentConnection> initial;
  final bool Function() stillValid;

  @override
  State<LocalAgentConnectionsDialog> createState() => _ConnectionsState();
}

class _ConnectionsState extends State<LocalAgentConnectionsDialog> {
  late final _entries = [...widget.initial];
  final _selected = <String, TextEditingController>{};
  final _oauthAccess = <String, LocalAgentOAuthAccess>{};
  String? _error;

  void _deselect(String id) {
    _oauthAccess.remove(id);
    final controller = _selected.remove(id);
    if (controller == null) return;
    controller.clear();
    WidgetsBinding.instance.addPostFrameCallback((_) => controller.dispose());
  }

  @override
  void dispose() {
    for (final controller in _selected.values) {
      controller.clear();
      controller.dispose();
    }
    _selected.clear();
    _oauthAccess.clear();
    super.dispose();
  }

  Future<void> _edit([LocalAgentConnection? initial]) async {
    if (!widget.stillValid()) return;
    final value = await showDialog<LocalAgentConnection>(
      context: context,
      builder: (_) => _ConnectionEditor(initial: initial, stillValid: widget.stillValid),
    );
    if (!mounted || !widget.stillValid() || value == null) return;
    final next = [..._entries.where((item) => item.id != value.id), value];
    if (!validLocalAgentCatalog(next)) {
      setState(() => _error = 'agentConnections.invalid');
      return;
    }
    setState(() {
      _deselect(value.id);
      if (initial == null) {
        _entries.add(value);
      } else {
        _entries[_entries.indexWhere((item) => item.id == value.id)] = value;
      }
      _error = null;
    });
  }

  Future<void> _remove(LocalAgentConnection connection) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('agentConnections.remove'.tr()),
        content: Text('agentConnections.removeHint'.tr()),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false),
            child: Text('agentRunner.cancel'.tr()),),
          FilledButton(onPressed: () => Navigator.pop(context, true),
            child: Text('agentConnections.remove'.tr()),),
        ],
      ),
    );
    if (!mounted || !widget.stillValid() || confirmed != true) return;
    setState(() {
      _deselect(connection.id);
      _entries.removeWhere((entry) => entry.id == connection.id);
      _error = null;
    });
  }

  Future<void> _authorize(LocalAgentConnection entry) async {
    if (!widget.stillValid() || !_selected.containsKey(entry.id)) return;
    final access = await showDialog<LocalAgentOAuthAccess>(
      context: context,
      builder: (_) => LocalAgentDeviceOAuthDialog(
        connection: entry,
        stillValid: () => mounted && widget.stillValid() &&
            _selected.containsKey(entry.id) && _entries.any((item) => identical(item, entry)),
      ),
    );
    if (!mounted || !widget.stillValid() || access == null ||
        !_selected.containsKey(entry.id) || !_entries.any((item) => identical(item, entry))) {
      return;
    }
    setState(() {
      _selected[entry.id]!.clear();
      _oauthAccess[entry.id] = access;
      _error = null;
    });
  }

  void _submit({required bool select}) {
    if (!widget.stillValid() || !validLocalAgentCatalog(_entries)) return;
    final picked = <LocalAgentConnectionSelection>[
      if (select)
        for (final entry in _entries)
          if (entry.enabled && _selected.containsKey(entry.id))
            LocalAgentConnectionSelection(entry, entry.grant(
              _oauthAccess[entry.id]?.token ?? _selected[entry.id]!.text,
              _oauthAccess[entry.id]?.expiresAt,
            ),),
    ];
    if ((select && picked.isEmpty) ||
        !validLocalAgentMcpGrants(picked.map((item) => item.grant).toList())) {
      setState(() => _error = 'agentConnections.invalid');
      return;
    }
    Navigator.pop(context, LocalAgentConnectionDraft(
      List.unmodifiable(_entries), List.unmodifiable(picked),
    ),);
  }

  @override
  Widget build(BuildContext context) {
    context.watch<UserWorkspaceBloc?>();
    if (!widget.stillValid()) {
      return AlertDialog(
        title: Text('agentConnections.title'.tr()),
        content: Text('agentConnections.changed'.tr()),
        actions: [TextButton(onPressed: () => Navigator.pop(context),
          child: Text('agentRunner.close'.tr()),),],
      );
    }
    return AlertDialog(
      title: Text('agentConnections.title'.tr()),
      content: SizedBox(
        width: 540,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('agentConnections.catalogHint'.tr()),
              Align(alignment: AlignmentDirectional.centerStart,
                child: OutlinedButton.icon(
                  onPressed: _entries.length >= maxLocalAgentConnections ? null : () => _edit(),
                  icon: const Icon(Icons.add),
                  label: Text('agentConnections.add'.tr()),
                ),),
              if (_entries.isEmpty) Text('agentConnections.empty'.tr()),
              for (final entry in _entries) ...[
                const Divider(),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: _selected.containsKey(entry.id),
                  title: Text(entry.name),
                  subtitle: Text('${entry.label}\n${entry.url}\n${entry.allowedTools.join(', ')}'),
                  onChanged: !entry.enabled ? null : (value) => setState(() {
                    if (value == true) {
                      if (_selected.length >= maxLocalAgentRunConnections) {
                        _error = 'agentConnections.limit';
                        return;
                      }
                      _selected[entry.id] = TextEditingController();
                    } else {
                      _deselect(entry.id);
                    }
                    _error = null;
                  }),
                ),
                Wrap(
                  alignment: WrapAlignment.end,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(entry.enabled ? 'agentConnections.enabled'.tr() : 'agentConnections.disabled'.tr()),
                    Switch(value: entry.enabled, onChanged: (value) => setState(() {
                      _deselect(entry.id);
                      _entries[_entries.indexWhere((item) => item.id == entry.id)] =
                          entry.withEnabled(value);
                    }),),
                    IconButton(tooltip: 'agentConnections.edit'.tr(),
                      icon: const Icon(Icons.edit_outlined), onPressed: () => _edit(entry),),
                    IconButton(tooltip: 'agentConnections.remove'.tr(),
                      icon: const Icon(Icons.delete_outline), onPressed: () => _remove(entry),),
                  ],
                ),
                if (_selected.containsKey(entry.id)) ...[
                  if (_oauthAccess.containsKey(entry.id))
                    Text('agentOAuth.selected'.tr())
                  else TextField(
                    key: ValueKey(entry.id),
                    controller: _selected[entry.id],
                    obscureText: true,
                    enableSuggestions: false,
                    autocorrect: false,
                    decoration: InputDecoration(labelText: 'agentConnections.token'.tr()),
                  ),
                  Wrap(spacing: 8, children: [
                    OutlinedButton(onPressed: () => _authorize(entry), child: Text('agentOAuth.title'.tr())),
                    if (_oauthAccess.containsKey(entry.id))
                      TextButton(onPressed: () => setState(() => _oauthAccess.remove(entry.id)),
                        child: Text('agentOAuth.forget'.tr()),),
                  ],),
                ],
              ],
              if (_error != null) Text(_error!.tr(),
                style: TextStyle(color: Theme.of(context).colorScheme.error),),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text('agentRunner.cancel'.tr())),
        OutlinedButton(onPressed: () => _submit(select: false), child: Text('agentConnections.saveOnly'.tr())),
        FilledButton(onPressed: _selected.isEmpty ? null : () => _submit(select: true),
          child: Text('agentConnections.saveSelect'.tr()),),
      ],
    );
  }
}

class _ConnectionEditor extends StatefulWidget {
  const _ConnectionEditor({this.initial, required this.stillValid});
  final LocalAgentConnection? initial;
  final bool Function() stillValid;
  @override
  State<_ConnectionEditor> createState() => _ConnectionEditorState();
}

class _ConnectionEditorState extends State<_ConnectionEditor> {
  late final _name = TextEditingController(text: widget.initial?.name);
  late final _label = TextEditingController(text: widget.initial?.label);
  late final _url = TextEditingController(text: widget.initial?.url);
  late final _tools = TextEditingController(text: widget.initial?.allowedTools.join(', '));
  bool _invalid = false;

  @override
  void dispose() {
    for (final c in [_name, _label, _url, _tools]) { c.dispose(); }
    super.dispose();
  }

  void _save() {
    if (!widget.stillValid()) return;
    final connection = LocalAgentConnection(
      id: widget.initial?.id ?? nanoid(), name: _name.text.trim(),
      label: _label.text.trim(), url: _url.text.trim(),
      allowedTools: parseAllowedMcpTools(_tools.text),
      enabled: widget.initial?.enabled ?? true,
    );
    if (!connection.isValid) {
      setState(() => _invalid = true);
      return;
    }
    Navigator.pop(context, connection);
  }

  @override
  Widget build(BuildContext context) {
    context.watch<UserWorkspaceBloc?>();
    final valid = widget.stillValid();
    return AlertDialog(
      title: Text('agentConnections.edit'.tr()),
      content: SizedBox(width: 440, child: SingleChildScrollView(
        child: valid ? Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('agentConnections.endpointHint'.tr()),
            for (final (controller, key) in [
              (_name, 'agentConnections.name'), (_label, 'agentRunner.serverLabel'),
              (_url, 'agentRunner.serverUrl'), (_tools, 'agentRunner.allowedTools'),
            ])
              Padding(padding: const EdgeInsets.only(top: 8),
                child: TextField(controller: controller,
                  decoration: InputDecoration(labelText: key.tr()),),),
            if (_invalid) Text('agentConnections.invalid'.tr(),
              style: TextStyle(color: Theme.of(context).colorScheme.error),),
          ],
        ) : Text('agentConnections.changed'.tr()),
      ),),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text('agentRunner.cancel'.tr())),
        FilledButton(onPressed: valid ? _save : null, child: Text('agentConnections.saveOnly'.tr())),
      ],
    );
  }
}
