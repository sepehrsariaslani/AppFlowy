import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/plugins/ai_chat/application/chat_edit_document_service.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_memory_store.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_connections.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_skill_service.dart';
import 'package:appflowy/plugins/ai_chat/presentation/local_agent_skill_picker.dart';
import 'package:appflowy/plugins/ai_chat/presentation/local_agent_pipeline_dialog.dart';
import 'package:appflowy/plugins/ai_chat/presentation/local_agent_web_search_dialog.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart' show WorkspaceTypePB;
import 'package:appflowy/plugins/ai_chat/presentation/local_agent_connections_dialog.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_chat_core/flutter_chat_core.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:nanoid/nanoid.dart';
import 'package:url_launcher/url_launcher.dart';

class LocalAgentRunnerDialog extends StatefulWidget {
  const LocalAgentRunnerDialog({
    super.key,
    required this.documentBloc,
    required this.editorState,
    required this.workspaceId,
  });

  final DocumentBloc documentBloc;
  final EditorState editorState;
  final String workspaceId;

  static Future<void> show(
    BuildContext context, {
    required DocumentBloc documentBloc,
    required EditorState editorState,
    required String workspaceId,
  }) {
    return showDialog<void>(
      context: context,
      builder: (context) => Directionality(
        textDirection: Directionality.of(context),
        child: LocalAgentRunnerDialog(
          documentBloc: documentBloc,
          editorState: editorState,
          workspaceId: workspaceId,
        ),
      ),
    );
  }

  @override
  State<LocalAgentRunnerDialog> createState() =>
      _LocalAgentRunnerDialogState();
}

class _LocalAgentRunnerDialogState extends State<LocalAgentRunnerDialog> {
  static const _outputPreviewPageCharacters = 5000;

  final _store = const LocalAgentDefinitionStore();
  final _historyStore = const LocalAgentRunHistoryStore();
  final _runtime = const LocalAgentRuntime();
  final _memoryStore = const LocalAgentMemoryStore();
  final _connectionStore = const LocalAgentConnectionStore();
  List<LocalAgentConnectionSelection> _selectedConnections = const [];
  LocalAgentConnectionScope? _connectionScope;
  LocalAgentMemoryScope? _skillScope;
  LocalAgentSkillSnapshot? _skill;
  final _name = TextEditingController();
  final _instructions = TextEditingController();
  final _model = TextEditingController(text: 'gpt-6.2-astra');
  final _serverLabel = TextEditingController();
  final _serverUrl = TextEditingController();
  final _allowedTools = TextEditingController();
  final _apiKey = TextEditingController();
  final _mcpAuthorization = TextEditingController();
  final _task = TextEditingController();

  List<LocalAgentDefinition> _agents = const [];
  List<LocalAgentRunHistoryEntry> _runHistory = const [];
  final Map<String, _EphemeralRunInput> _ephemeralRunInputs = {};
  bool _agentStoreLoaded = false;
  bool _agentStoreFailed = false;
  bool _historyLoaded = false;
  bool _historyLoadFailed = false;
  bool _historySaveFailed = false;
  bool _historyMutationBusy = false;
  String? _historyMutationStatusKey;
  bool _showAllHistory = false;
  int _historyOutputPage = 0;
  late final Future<void> _historyLoadFuture;
  late final String? _dialogAccountId;
  String? _selectedAgentId;
  bool _includeDocument = false;
  LocalAgentMemoryScope? _loadedMemoryScope;
  String? _memoryNote;
  bool _includeMemory = false;
  bool _confirmDataDisclosure = false;
  bool _saveResponseInHistory = false;
  bool _busy = false;
  LocalAgentRunCancellation? _activeCancellation;
  bool _runIsUncertain = false;
  String? _statusKey;
  List<String>? _statusArguments;
  String _output = '';
  LocalAgentMemoryScope? _restrictedOutputScope;

  bool get _canShowOutput => _isCurrentWorkspace() &&
      (_restrictedOutputScope == null || _memoryScopeMatches(_restrictedOutputScope!));
  String? _insertStatusKey;
  bool _insertIsUncertain = false;
  bool _insertAccepted = false;
  String _lastMcpUrl = '';
  String? _historyOutputId;

  int get _outputPageCount =>
      (_output.runes.length + _outputPreviewPageCharacters - 1) ~/
      _outputPreviewPageCharacters;

  String get _visibleOutputPage {
    final start = _historyOutputPage * _outputPreviewPageCharacters;
    return String.fromCharCodes(
      _output.runes.skip(start).take(_outputPreviewPageCharacters),
    );
  }

  bool get _historyOutputIsTruncated =>
      _historyOutputId != null &&
      _runHistory.firstWhereOrNull(
            (entry) => entry.operationId == _historyOutputId,
          )?.outputTruncated ==
          true;

  @override
  void initState() {
    super.initState();
    _dialogAccountId = context.read<UserWorkspaceBloc?>()?.state.userProfile.id.toString();
    _loadAgents();
    _historyLoadFuture = _loadRunHistory();
  }

  void _onServerUrlChanged(String value) {
    final currentUrl = value.trim();
    if (currentUrl.isNotEmpty) {
      _includeMemory = false;
      _clearSkill();
    }
    if (_lastMcpUrl.isNotEmpty && currentUrl != _lastMcpUrl) {
      _mcpAuthorization.clear();
    }
    _lastMcpUrl = currentUrl;
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _activeCancellation?.cancel();
    _clearSkill();
    _clearConnectionSelection();
    _ephemeralRunInputs.clear();
    // Secrets live only in these controllers for the lifetime of this dialog.
    _apiKey.clear();
    _mcpAuthorization.clear();
    _name.dispose();
    _instructions.dispose();
    _model.dispose();
    _serverLabel.dispose();
    _serverUrl.dispose();
    _allowedTools.dispose();
    _apiKey.dispose();
    _mcpAuthorization.dispose();
    _task.dispose();
    super.dispose();
  }

  Future<void> _loadRunHistory() async {
    try {
      final history = await _historyStore.load(widget.workspaceId);
      if (!mounted) return;
      setState(() {
        _runHistory = history;
        _historyLoaded = true;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _historyLoaded = true;
        _historyLoadFailed = true;
      });
    }
  }

  Future<void> _recordRun(
    LocalAgentDefinition agent,
    LocalAgentRunResult result, {
    required String task,
    required bool includedDocument,
    List<String> knownSecrets = const [],
    List<String> sensitivePromptParts = const [],
    bool saveResponse = false,
  }) async {
    await _historyLoadFuture;
    if (!_isCurrentWorkspace()) return;
    // Retry context is memory-only. The persisted history deliberately omits
    // task text, document text, API keys, MCP authorization, and tool args.
    if (mounted) {
      while (_ephemeralRunInputs.length >= 100) {
        _ephemeralRunInputs.remove(_ephemeralRunInputs.keys.first);
      }
      _ephemeralRunInputs[result.operationId] = _EphemeralRunInput(
        task: task,
        includedDocument: includedDocument,
      );
    }
    final safeOutput = saveResponse && _isCurrentWorkspace() &&
            result.status == LocalAgentRunStatus.completed
        ? _redactKnownSecrets(
            result.text,
            [...knownSecrets, ...sensitivePromptParts],
          )
        : '';
    final entry = LocalAgentRunHistoryEntry(
      operationId: result.operationId,
      agentId: agent.id,
      status: result.status,
      createdAt: DateTime.now(),
      output: safeOutput,
      outputTruncated: result.status == LocalAgentRunStatus.completed &&
          safeOutput.isNotEmpty &&
           (safeOutput.runes.length > maxLocalAgentRunOutputCharacters ||
               safeOutput != result.text),
    );
    try {
      final history = await _historyStore.append(widget.workspaceId, entry);
      if (!mounted) return;
      setState(() {
        _runHistory = history;
        _historySaveFailed = false;
        _ephemeralRunInputs.removeWhere(
          (operationId, _) =>
              !history.any((entry) => entry.operationId == operationId),
        );
      });
    } catch (_) {
      _ephemeralRunInputs.remove(result.operationId);
      if (!mounted) return;
      setState(() => _historySaveFailed = true);
    }
  }

  String _redactKnownSecrets(String value, List<String> knownSecrets) {
    var safe = value;
    for (final secret in knownSecrets) {
      if (secret.isNotEmpty) safe = safe.replaceAll(secret, '[redacted]');
    }
    return safe;
  }

  String _historyStatusKey(LocalAgentRunStatus status) {
    switch (status) {
      case LocalAgentRunStatus.completed:
        return 'agentRunner.historyCompleted';
      case LocalAgentRunStatus.rejected:
        return 'agentRunner.historyRejected';
      case LocalAgentRunStatus.permissionRejected:
        return 'agentRunner.historyPermissionRejected';
      case LocalAgentRunStatus.uncertain:
        return 'agentRunner.historyUncertain';
      case LocalAgentRunStatus.cancelled:
        return 'agentRunner.historyCancelled';
      case LocalAgentRunStatus.approvalCancelled:
        return 'agentRunner.historyApprovalCancelled';
      case LocalAgentRunStatus.approvalLimit:
        return 'agentRunner.historyApprovalLimit';
    }
  }

  void _retryHistoryEntry(LocalAgentRunHistoryEntry entry) {
    if (_busy || _historyMutationBusy || _runIsUncertain ||
        _insertIsUncertain || !_isCurrentWorkspace()) {
      return;
    }
    final agent = _agents
        .where((candidate) => candidate.id == entry.agentId)
        .firstOrNull;
    if (agent == null) {
      _setStatus('agentRunner.historyAgentUnavailable');
      return;
    }
    final input = _ephemeralRunInputs[entry.operationId];
    _selectAgent(agent.id);
    setState(() {
      if (input != null) {
        _task.text = input.task;
        _includeDocument = input.includedDocument;
      } else {
        // Prompt and document text are never recovered from persistent history.
        // Clear any previous form text so retry cannot reuse the wrong request.
        _task.clear();
        _includeDocument = false;
      }
      _confirmDataDisclosure = false;
      _output = '';
      _restrictedOutputScope = null;
      _historyOutputPage = 0;
      _historyOutputId = null;
      _insertStatusKey = null;
      _insertAccepted = false;
    });
    _setStatus(input == null
        ? 'agentRunner.historyRetryNeedsTask'
        : 'agentRunner.historyRetryPrepared',);
  }

  void _openHistoryOutput(LocalAgentRunHistoryEntry entry) {
    if (_busy || _historyMutationBusy || _runIsUncertain ||
        _insertIsUncertain || !_isCurrentWorkspace()) {
      return;
    }
    setState(() {
      _output = entry.output;
      _restrictedOutputScope = null;
      _historyOutputPage = 0;
      _historyOutputId = entry.operationId;
      _insertStatusKey = null;
      _insertIsUncertain = false;
      _insertAccepted = false;
      _statusKey = entry.output.isEmpty ? _historyStatusKey(entry.status) : null;
      _statusArguments = null;
    });
  }

  void _cancelActiveRun() {
    final cancellation = _activeCancellation;
    if (cancellation == null || cancellation.isCancelled) return;
    cancellation.cancel();
    _setStatus('agentRunner.cancellationRequested');
  }

  Future<void> _loadAgents() async {
    List<LocalAgentDefinition> agents;
    try {
      agents = await _store.load(widget.workspaceId);
    } catch (_) {
      if (mounted) {
        setState(() {
          _agentStoreFailed = true;
          _statusKey = 'agentRunner.loadFailed';
        });
      }
      return;
    }
    if (!mounted) return;
    setState(() {
      _agents = agents;
      _agentStoreLoaded = true;
    });
    if (agents.isNotEmpty) _selectAgent(agents.first.id);
  }

  void _selectAgent(String? id) {
    _clearSkill();
    _clearConnectionSelection();
    _resetMemorySelection();
    _mcpAuthorization.clear();
    _confirmDataDisclosure = false;
    _saveResponseInHistory = false;
    final agent = _agents.where((candidate) => candidate.id == id).firstOrNull;
    _lastMcpUrl = agent?.mcpServerUrl.trim() ?? '';
    setState(() {
      _selectedAgentId = agent?.id;
      _name.text = agent?.name ?? '';
      _instructions.text = agent?.instructions ?? '';
      _model.text = agent?.model ?? 'gpt-6.2-astra';
      _serverLabel.text = agent?.mcpServerLabel ?? '';
      _serverUrl.text = agent?.mcpServerUrl ?? '';
      _allowedTools.text = agent?.mcpAllowedTools.join(', ') ?? '';
      _output = '';
      _restrictedOutputScope = null;
      _historyOutputPage = 0;
      _historyOutputId = null;
      _statusKey = null;
      _statusArguments = null;
      _insertStatusKey = null;
      _insertAccepted = false;
    });
  }

  void _newAgent() {
    _clearSkill();
    _clearConnectionSelection();
    _resetMemorySelection();
    _mcpAuthorization.clear();
    _confirmDataDisclosure = false;
    _saveResponseInHistory = false;
    _lastMcpUrl = '';
    setState(() {
      _selectedAgentId = null;
      _name.clear();
      _instructions.clear();
      _model.text = 'gpt-6.2-astra';
      _serverLabel.clear();
      _serverUrl.clear();
      _allowedTools.clear();
      _output = '';
      _restrictedOutputScope = null;
      _historyOutputPage = 0;
      _historyOutputId = null;
      _statusKey = null;
      _statusArguments = null;
      _insertStatusKey = null;
      _insertAccepted = false;
    });
  }

  Future<void> _openPublicResearch() async {
    if (_busy || _historyMutationBusy || _runIsUncertain || _insertIsUncertain ||
        kIsWeb || !_isCurrentWorkspace()) {
      return;
    }
    final accountId = _dialogAccountId;
    if (accountId == null) return;
    setState(() {
      _busy = true;
      _confirmDataDisclosure = false;
    });
    try {
      await showDialog<void>(
        context: context,
        barrierDismissible: false,
        builder: (_) => LocalAgentWebSearchDialog(
          accountId: accountId, workspaceId: widget.workspaceId,
          initialModel: _model.text.trim(), stillValid: _isCurrentWorkspace,
        ),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openPipeline() async {
    if (_busy || _historyMutationBusy || _runIsUncertain || _insertIsUncertain ||
        !_agentStoreLoaded || _agentStoreFailed || kIsWeb) {
      return;
    }
    final scope = _memoryScopeFor(_selectedAgentId);
    if (scope == null || !_skillScopeMatches(scope)) {
      _setStatus('agentPipeline.changed');
      return;
    }
    setState(() { _busy = true; _clearSkill(); _clearConnectionSelection();
      _resetMemorySelection(); _mcpAuthorization.clear(); });
    try {
      final agents = await const LocalAgentDefinitionStore().load(widget.workspaceId);
      if (!_skillScopeMatches(scope)) return;
      await showDialog<void>(
        context: context,
        builder: (_) => LocalAgentPipelineDialog(agents: agents,
          workspaceId: widget.workspaceId, accountId: scope.accountId,
          stillValid: () => _skillScopeMatches(scope),),
      );
    } catch (_) {
      if (mounted) _setStatus('agentPipeline.changed');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _clearSkill() {
    _skill = null;
    _skillScope = null;
    _confirmDataDisclosure = false;
  }

  bool _skillScopeMatches(LocalAgentMemoryScope scope) =>
      _memoryScopeMatches(scope) &&
      context.read<UserWorkspaceBloc?>()?.state.currentWorkspace?.workspaceType == WorkspaceTypePB.LocalW;

  LocalAgentSkillService _skillService(LocalAgentMemoryScope scope) =>
      LocalAgentSkillService(accountId: scope.accountId, workspaceId: scope.workspaceId,
        stillValid: () => _skillScopeMatches(scope),);

  Future<void> _chooseSkill() async {
    if (_busy || _historyMutationBusy || _runIsUncertain || _insertIsUncertain ||
        _selectedConnections.isNotEmpty || _serverUrl.text.trim().isNotEmpty) {
      return;
    }
    final scope = _memoryScopeFor(_selectedAgentId);
    if (scope == null || !_skillScopeMatches(scope)) {
      _setStatus('agentSkill.changed');
      return;
    }
    setState(() { _busy = true; _clearSkill(); });
    try {
      final skill = await showDialog<LocalAgentSkillSnapshot>(
        context: context,
        builder: (_) => LocalAgentSkillPicker(service: _skillService(scope)),
      );
      if (!_skillScopeMatches(scope)) {
        _finishRunBeforeRequest('agentSkill.changed');
        return;
      }
      setState(() {
        _busy = false;
        _skill = skill;
        _skillScope = skill == null ? null : scope;
        if (skill != null) {
          _includeMemory = false;
          _saveResponseInHistory = false;
        }
      });
    } catch (_) {
      _finishRunBeforeRequest('agentSkill.failed');
    }
  }

  void _clearConnectionSelection() {
    _selectedConnections = const [];
    _connectionScope = null;
    _confirmDataDisclosure = false;
  }

  LocalAgentConnectionScope? _currentConnectionScope() {
    final scope = _memoryScopeFor(_selectedAgentId);
    return scope == null ? null : LocalAgentConnectionScope(scope.accountId, scope.workspaceId);
  }

  bool _connectionScopeMatches(LocalAgentConnectionScope scope, String? agentId) =>
      _selectedAgentId == agentId && _currentConnectionScope()?.key == scope.key;

  Future<void> _manageConnections() async {
    if (_busy || _historyMutationBusy || _runIsUncertain || _insertIsUncertain) return;
    final scope = _currentConnectionScope();
    final agentId = _selectedAgentId;
    if (scope == null) {
      _setStatus('agentConnections.changed');
      return;
    }
    bool valid() => _connectionScopeMatches(scope, agentId);
    setState(() {
      _busy = true;
      _clearConnectionSelection();
    });
    try {
      final original = await _connectionStore.load(scope);
      if (!valid()) {
        _finishRunBeforeRequest('agentConnections.changed');
        return;
      }
      final draft = await showDialog<LocalAgentConnectionDraft>(
        context: context,
        builder: (_) => LocalAgentConnectionsDialog(initial: original, stillValid: valid),
      );
      if (!valid()) {
        _finishRunBeforeRequest('agentConnections.changed');
        return;
      }
      if (draft == null) {
        setState(() => _busy = false);
        return;
      }
      if (!await _connectionStore.replace(scope: scope, expected: original,
          entries: draft.entries, stillValid: valid,) || !valid()) {
        _finishRunBeforeRequest('agentConnections.changed');
        return;
      }
      final fresh = await _connectionStore.load(scope);
      if (!valid() || catalogSnapshot(fresh) != catalogSnapshot(draft.entries)) {
        _finishRunBeforeRequest('agentConnections.changed');
        return;
      }
      setState(() {
        _busy = false;
        _selectedConnections = draft.selected;
        _connectionScope = draft.selected.isEmpty ? null : scope;
        _mcpAuthorization.clear();
        if (draft.selected.isNotEmpty) {
          _clearSkill();
          _includeMemory = false;
          _saveResponseInHistory = false;
        }
        _statusKey = 'agentConnections.saved';
        _statusArguments = null;
      });
    } catch (_) {
      _finishRunBeforeRequest('agentConnections.storageFailed');
    }
  }

  void _resetMemorySelection() {
    _loadedMemoryScope = null;
    _memoryNote = null;
    _includeMemory = false;
  }

  LocalAgentMemoryScope? _memoryScopeFor(String? agentId) {
    if (!_isCurrentWorkspace() || agentId == null || agentId.isEmpty || kIsWeb) return null;
    final state = context.read<UserWorkspaceBloc?>()?.state;
    if (state == null ||
        state.currentWorkspace?.workspaceId != widget.workspaceId) {
      return null;
    }
    final accountId = state.userProfile.id.toString();
    if (accountId.isEmpty || accountId == '0') return null;
    return LocalAgentMemoryScope(
      accountId: accountId, workspaceId: widget.workspaceId, agentId: agentId,
    );
  }

  bool _memoryScopeMatches(LocalAgentMemoryScope scope) =>
      _memoryScopeFor(_selectedAgentId)?.key == scope.key;

  Future<void> _manageMemory() async {
    if (_busy || _historyMutationBusy || _runIsUncertain || _insertIsUncertain ||
        !_agentStoreLoaded || _agentStoreFailed) {
      return;
    }
    final scope = _memoryScopeFor(_selectedAgentId);
    if (scope == null) {
      _setStatus('agentMemory.unavailable');
      return;
    }
    setState(() {
      _busy = true;
      _resetMemorySelection();
      _confirmDataDisclosure = false;
    });
    try {
      final original = await _memoryStore.load(scope);
      if (!_memoryScopeMatches(scope)) {
        _finishRunBeforeRequest('agentMemory.unavailable');
        return;
      }
      final edited = await showDialog<String>(
        context: context,
        builder: (_) => _AgentMemoryNoteDialog(
          initialNote: original,
          stillValid: () => _memoryScopeMatches(scope),
        ),
      );
      if (!_memoryScopeMatches(scope)) {
        _finishRunBeforeRequest('agentMemory.unavailable');
        return;
      }
      if (edited == null) {
        setState(() => _busy = false);
        return;
      }
      final confirmed = await _memoryStore.replace(
        scope: scope, expected: original, note: edited,
        stillValid: () => _memoryScopeMatches(scope),
      );
      if (!_memoryScopeMatches(scope)) {
        _finishRunBeforeRequest('agentMemory.unavailable');
        return;
      }
      if (!confirmed) {
        _finishRunBeforeRequest('agentMemory.changed');
        return;
      }
      final fresh = await _memoryStore.load(scope);
      final expected = edited.trim().isEmpty ? '' : edited;
      if (!_memoryScopeMatches(scope) || fresh != expected) {
        _finishRunBeforeRequest('agentMemory.changed');
        return;
      }
      setState(() {
        _busy = false;
        _loadedMemoryScope = scope;
        _memoryNote = fresh;
        _statusKey = fresh.isEmpty ? 'agentMemory.cleared' : 'agentMemory.ready';
        _statusArguments = null;
      });
    } catch (_) {
      _finishRunBeforeRequest('agentMemory.storageFailed');
    }
  }

  Future<void> _chooseTemplate() async {
    if (_busy || _historyMutationBusy || _runIsUncertain ||
        _insertIsUncertain || !_agentStoreLoaded || _agentStoreFailed ||
        !_isCurrentWorkspace()) {
      return;
    }
    final template = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text('agentRunner.templateLibrary'.tr()),
        content: SizedBox(
          width: 440,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('agentRunner.templateLibraryHint'.tr()),
                for (final id in ['summarize', 'rewrite', 'translate', 'actions'])
                  ListTile(
                    title: Text('agentRunner.templates.$id.name'.tr()),
                    subtitle: Text('agentRunner.templates.$id.instructions'.tr()),
                    onTap: () => Navigator.pop(dialogContext, id),
                  ),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: Text('agentRunner.cancel'.tr()),
          ),
        ],
      ),
    );
    if (template == null || !_isCurrentWorkspace() || _busy ||
        _historyMutationBusy || _runIsUncertain || _insertIsUncertain) {
      return;
    }
    // A template is a fresh, unsaved definition. Never copy a credential,
    // tool allowlist, document scope, task or prior execution consent.
    final model = _model.text.trim();
    _newAgent();
    setState(() {
      _name.text = 'agentRunner.templates.$template.name'.tr();
      _instructions.text = 'agentRunner.templates.$template.instructions'.tr();
      _model.text = model;
      _task.clear();
      _apiKey.clear();
      _includeDocument = false;
      _confirmDataDisclosure = false;
      _saveResponseInHistory = false;
      _statusKey = 'agentRunner.templateDraftReady';
    });
  }

  Future<void> _saveAgent() async {
    if (_busy || _historyMutationBusy || !_agentStoreLoaded || _agentStoreFailed) {
      return;
    }
    final name = _name.text.trim();
    final instructions = _instructions.text.trim();
    final model = _model.text.trim();
    final serverUrl = _serverUrl.text.trim();
    final tools = parseAllowedMcpTools(_allowedTools.text);
    if (name.isEmpty || instructions.isEmpty || model.isEmpty) {
      _setStatus('agentRunner.missingDefinition');
      return;
    }
    if (serverUrl.isNotEmpty &&
        (!isAllowedRemoteMcpUrl(serverUrl) ||
            !isValidMcpServerLabel(_serverLabel.text) ||
            tools.isEmpty ||
            tools.any((tool) => !isValidMcpToolName(tool)))) {
      _setStatus('agentRunner.invalidMcp');
      return;
    }
    final agent = LocalAgentDefinition(
      id: _selectedAgentId ?? nanoid(),
      name: name,
      instructions: instructions,
      model: model,
      mcpServerLabel: _serverLabel.text.trim(),
      mcpServerUrl: serverUrl,
      mcpAllowedTools: tools,
    );
    final expected = List<LocalAgentDefinition>.unmodifiable(_agents);
    final selectedId = _selectedAgentId;
    final next = [...expected.where((item) => item.id != agent.id), agent];
    setState(() => _busy = true);
    var saved = false;
    try {
      saved = await _store.replace(
        workspaceId: widget.workspaceId,
        expected: expected,
        definitions: next,
        stillValid: () => _isCurrentWorkspace() && _selectedAgentId == selectedId,
      );
    } catch (_) {
      saved = false;
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (saved) {
        _agents = next;
        _selectedAgentId = agent.id;
        _statusKey = 'agentRunner.saved';
      } else {
        _statusKey = 'agentRunner.saveFailed';
      }
    });
  }

  Future<void> _deleteAgent() async {
    if (_busy || _historyMutationBusy || !_agentStoreLoaded || _agentStoreFailed) {
      return;
    }
    final id = _selectedAgentId;
    if (id == null) return;
    final memoryScope = _memoryScopeFor(id);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text('agentRunner.deleteConfirmTitle'.tr()),
        content: Text(
          '${'agentRunner.deleteConfirmBody'.tr()}\n\n'
          '${'agentMemory.deleteAgentHint'.tr()}',
        ),
        actions: [
          if (_activeCancellation != null)
            TextButton(
              onPressed: () {
                _cancelActiveRun();
                Navigator.of(dialogContext).pop();
              },
              child: Text('agentRunner.cancelRun'.tr()),
            ),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text('agentRunner.cancel'.tr()),
          ),
          FilledButton.tonal(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text('agentRunner.deleteAgent'.tr()),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted || !_isCurrentWorkspace() ||
        _selectedAgentId != id || _busy) {
      return;
    }
    if (!kIsWeb && (memoryScope == null || !_memoryScopeMatches(memoryScope))) {
      _setStatus('agentMemory.unavailable');
      return;
    }
    final expected = List<LocalAgentDefinition>.unmodifiable(_agents);
    final next = expected.where((agent) => agent.id != id).toList();
    setState(() => _busy = true);
    var saved = false;
    var memoryCleanupFailed = false;
    try {
      saved = await _store.replace(
        workspaceId: widget.workspaceId,
        expected: expected,
        definitions: next,
        stillValid: () => _isCurrentWorkspace() && _selectedAgentId == id,
      );
      // Never delete memory for a definition whose removal was rejected.
      if (saved && memoryScope != null) {
        try {
          final note = await _memoryStore.load(memoryScope);
          memoryCleanupFailed = !await _memoryStore.replace(
            scope: memoryScope, expected: note, note: '',
            stillValid: () => _memoryScopeMatches(memoryScope),
          );
        } catch (_) {
          memoryCleanupFailed = true;
        }
      }
    } catch (_) {
      saved = false;
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (saved) {
        _agents = next;
      } else {
        _statusKey = 'agentRunner.saveFailed';
      }
    });
    if (!saved) return;
    if (next.isEmpty) {
      _newAgent();
    } else {
      _selectAgent(next.first.id);
    }
    _setStatus(memoryCleanupFailed ? 'agentMemory.changed' : 'agentRunner.deleted');
  }

  Future<void> _openApiKeys() async {
    try {
      final opened = await launchUrl(
        Uri.parse('https://platform.openai.com/api-keys'),
        mode: LaunchMode.externalApplication,
      );
      if (!opened) _setStatus('agentRunner.openLinkFailed');
    } catch (_) {
      _setStatus('agentRunner.openLinkFailed');
    }
  }

  bool _isCurrentWorkspace() => mounted && _dialogAccountId != null &&
      _dialogAccountId != '0' &&
      context.read<UserWorkspaceBloc?>()?.state.userProfile.id.toString() == _dialogAccountId &&
      context.read<UserWorkspaceBloc?>()?.state.currentWorkspace?.workspaceId ==
          widget.workspaceId;

  bool _hasOpenDocument() => _isCurrentWorkspace() &&
      !widget.documentBloc.isClosing && !widget.editorState.isDisposed;

  Future<bool> _canReadCurrentPage() async {
    if (!_hasOpenDocument()) return false;
    try {
      final view = (await ViewBackendService.getView(
        widget.documentBloc.documentId,
      )).toNullable();
      if (view == null || !view.layout.isDocumentView) return false;
      final allowed = await RustPageAccessLevelRepositoryImpl().canReadPage(
        widget.documentBloc.documentId,
      );
      return allowed && _hasOpenDocument();
    } catch (_) {
      return false;
    }
  }

  String _currentDocumentText() {
    final editorState = widget.editorState;
    if (editorState.isDisposed) return '';
    final chunks = <String>[];
    void visit(Node node) {
      final text = node.delta?.toPlainText();
      if (text != null && text.isNotEmpty) chunks.add(text);
      for (final child in node.children) {
        visit(child);
      }
    }

    for (final node in editorState.document.root.children) {
      visit(node);
    }
    return chunks.join('\n');
  }

  Future<void> _runAgent() async {
    if (_busy ||
        _historyMutationBusy ||
        _runIsUncertain ||
        _insertIsUncertain ||
        !_confirmDataDisclosure) {
      return;
    }
    final activeWorkspace = context
        .read<UserWorkspaceBloc?>()
        ?.state
        .currentWorkspace
        ?.workspaceId;
    if (activeWorkspace != widget.workspaceId) {
      _setStatus('agentRunner.workspaceChanged');
      return;
    }
    if (_selectedAgentId == null) {
      _setStatus('agentRunner.saveFirst');
      return;
    }
    if (!_agentStoreLoaded || _agentStoreFailed) {
      _setStatus('agentRunner.loadFailed');
      return;
    }
    final selectedAgent =
        _agents.where((item) => item.id == _selectedAgentId).firstOrNull;
    if (selectedAgent == null) {
      _setStatus('agentRunner.saveFirst');
      return;
    }
    if (_name.text.trim().isEmpty ||
        _instructions.text.trim().isEmpty ||
        _model.text.trim().isEmpty) {
      _setStatus('agentRunner.missingDefinition');
      return;
    }
    final selectedConnections = List<LocalAgentConnectionSelection>.unmodifiable(_selectedConnections);
    final connectionScope = _connectionScope;
    final catalogRun = selectedConnections.isNotEmpty;
    if (catalogRun && (connectionScope == null ||
        !_connectionScopeMatches(connectionScope, selectedAgent.id))) {
      _setStatus('agentConnections.changed');
      return;
    }
    final mcpUrl = catalogRun ? '' : _serverUrl.text.trim();
    final allowedTools = catalogRun ? <String>[] : parseAllowedMcpTools(_allowedTools.text);
    if (mcpUrl.isNotEmpty &&
        (!isAllowedRemoteMcpUrl(mcpUrl) ||
            !isValidMcpServerLabel(_serverLabel.text) ||
            allowedTools.isEmpty ||
            allowedTools.any((tool) => !isValidMcpToolName(tool)))) {
      _setStatus('agentRunner.invalidMcp');
      return;
    }
    // Run the configuration currently visible in the form. It can contain
    // unsaved edits, so never silently execute an older saved snapshot.
    final agent = LocalAgentDefinition(
      id: selectedAgent.id,
      name: _name.text.trim(),
      instructions: _instructions.text.trim(),
      model: _model.text.trim(),
      mcpServerLabel: catalogRun ? '' : _serverLabel.text.trim(),
      mcpServerUrl: mcpUrl,
      mcpAllowedTools: allowedTools,
    );
    if (kIsWeb) {
      _setStatus('agentRunner.webUnsupported');
      return;
    }
    if (_apiKey.text.trim().isEmpty || _task.text.trim().isEmpty) {
      _setStatus('agentRunner.keyAndTaskRequired');
      return;
    }

    final runScope = _memoryScopeFor(selectedAgent.id);
    if (runScope == null) {
      _setStatus('agentRunner.workspaceChanged');
      return;
    }
    final cancellation = LocalAgentRunCancellation();
    final task = _task.text;
    final includeDocument = _includeDocument;
    final apiKey = _apiKey.text;
    final mcpAuthorization = catalogRun ? '' : _mcpAuthorization.text;
    final skill = _skill;
    final skillScope = _skillScope;
    if (skill != null && (skillScope == null || !_skillScopeMatches(skillScope) ||
        catalogRun || mcpUrl.isNotEmpty || _includeMemory)) {
      _setStatus('agentSkill.changed');
      return;
    }
    final memoryScope = _includeMemory ? _loadedMemoryScope : null;
    final memory = _includeMemory ? _memoryNote : null;
    if (_includeMemory && (memoryScope == null || memory == null ||
        memory.trim().isEmpty || !_memoryScopeMatches(memoryScope) ||
        catalogRun || mcpUrl.isNotEmpty || !isValidLocalAgentMemory(memory))) {
      _setStatus('agentMemory.changed');
      return;
    }
    // A response can paraphrase notes; do not persist response text at all.
    final saveResponse = _saveResponseInHistory && memory == null && !catalogRun && skill == null;
    var documentText = '';
    Future<bool> requestValid() async {
      if (!_memoryScopeMatches(runScope) || cancellation.isCancelled) return false;
      final user = (await UserBackendService.getCurrentUserProfile()).toNullable();
      final workspace = (await UserBackendService.getCurrentWorkspace()).toNullable();
      if (!_memoryScopeMatches(runScope) || cancellation.isCancelled ||
          user?.id.toString() != runScope.accountId ||
          workspace?.id != runScope.workspaceId) {
        return false;
      }
      if (includeDocument && !await _canReadCurrentPage()) return false;
      return _memoryScopeMatches(runScope) && !cancellation.isCancelled &&
          (!includeDocument || (_hasOpenDocument() && _currentDocumentText() == documentText));
    }
    Future<bool> connectionsValid() async {
      if (!catalogRun) return true;
      if (connectionScope == null || !_connectionScopeMatches(connectionScope, selectedAgent.id) ||
          cancellation.isCancelled) {
        return false;
      }
      if (includeDocument && !await _canReadCurrentPage()) return false;
      final current = await _connectionStore.load(connectionScope);
      return _connectionScopeMatches(connectionScope, selectedAgent.id) &&
          !cancellation.isCancelled &&
          (!includeDocument || (_hasOpenDocument() && _currentDocumentText() == documentText)) &&
          currentLocalAgentConnections(
            selectedConnections.map((item) => item.connection).toList(), current,
          );
    }
    setState(() {
      _confirmDataDisclosure = false;
      _saveResponseInHistory = false;
      _includeMemory = false;
      _clearSkill();
      _clearConnectionSelection();
      _mcpAuthorization.clear();
      _busy = true;
      _activeCancellation = cancellation;
      _statusKey = null;
      _statusArguments = null;
      _output = '';
      _restrictedOutputScope = null;
      _historyOutputPage = 0;
      _historyOutputId = null;
      _insertStatusKey = null;
      _insertAccepted = false;
    });
    try {
      if (includeDocument) {
        if (widget.documentBloc.isClosing || widget.editorState.isDisposed) {
          _finishRunBeforeRequest('agentRunner.documentAccessDenied');
          return;
        }
        final canRead = await _canReadCurrentPage();
        if (cancellation.isCancelled) {
          await _finishPreflightCancellation(
            agent,
            cancellation,
            task,
            includeDocument,
          );
          return;
        }
        if (!canRead) {
          _finishRunBeforeRequest('agentRunner.documentAccessDenied');
          return;
        }
        if (widget.documentBloc.isClosing || widget.editorState.isDisposed) {
          _finishRunBeforeRequest('agentRunner.documentAccessDenied');
          return;
        }
        documentText = _currentDocumentText();
        if (documentText.length > 30000) {
          _finishRunBeforeRequest('agentRunner.documentTooLarge');
          return;
        }
      }
      if (cancellation.isCancelled) {
        await _finishPreflightCancellation(
          agent,
          cancellation,
          task,
          includeDocument,
        );
        return;
      }
      if (!_isCurrentWorkspace()) {
        _finishRunBeforeRequest('agentRunner.workspaceChanged');
        return;
      }
      if (includeDocument &&
          (widget.documentBloc.isClosing || widget.editorState.isDisposed)) {
        _finishRunBeforeRequest('agentRunner.documentAccessDenied');
        return;
      }
      if (memoryScope != null) {
        if (includeDocument && !await _canReadCurrentPage()) {
          _finishRunBeforeRequest('agentRunner.documentAccessDenied');
          return;
        }
        final fresh = await _memoryStore.load(memoryScope);
        if (!_memoryScopeMatches(memoryScope) || fresh != memory ||
            cancellation.isCancelled) {
          _resetMemorySelection();
          _finishRunBeforeRequest('agentMemory.changed');
          return;
        }
        if (includeDocument &&
            (!_hasOpenDocument() || _currentDocumentText() != documentText)) {
          _finishRunBeforeRequest('agentRunner.documentAccessDenied');
          return;
        }
      }
      if (skill != null && skillScope != null) {
        LocalAgentSkillSnapshot fresh;
        try {
          fresh = await _skillService(skillScope).read(skill.id);
        } catch (_) {
          _finishRunBeforeRequest('agentSkill.changed');
          return;
        }
        if (!skill.matches(fresh) || !_skillScopeMatches(skillScope) || cancellation.isCancelled ||
            (includeDocument && (!_hasOpenDocument() || _currentDocumentText() != documentText))) {
          _finishRunBeforeRequest('agentSkill.changed');
          return;
        }
        if (includeDocument && !await _canReadCurrentPage()) {
          _finishRunBeforeRequest('agentRunner.documentAccessDenied');
          return;
        }
        if (!_skillScopeMatches(skillScope) || cancellation.isCancelled ||
            (includeDocument && (!_hasOpenDocument() || _currentDocumentText() != documentText))) {
          _finishRunBeforeRequest('agentSkill.changed');
          return;
        }
      }
      final result = await _runtime.run(
        agent: agent,
        approvedMemory: memory,
        approvedSkillInstructions: skill?.instructions,
        approvedConnections: selectedConnections.map((item) => item.grant).toList(),
        connectionsStillAuthorized: catalogRun ? connectionsValid : null,
        requestStillAuthorized: requestValid,
        cancellation: cancellation,
        apiKey: apiKey,
        task: task,
        includeDocument: includeDocument,
        documentText: documentText,
        mcpAuthorization: mcpAuthorization,
        approveMcpCall: (approval) async {
          if (!await connectionsValid()) return null;
          final endpoint = catalogRun ? selectedConnections.firstWhere(
            (item) => item.grant.label == approval.serverLabel,
          ).grant.url : mcpUrl;
          final decision = await _approveMcpCall(approval, endpoint: endpoint);
          if (!await connectionsValid()) return null;
          return decision;
        },
      );
      if (mounted) setState(() => _activeCancellation = null);
      if (_memoryScopeMatches(runScope)) {
        await _recordRun(
          agent,
          result,
          task: task,
          includedDocument: includeDocument,
          knownSecrets: [apiKey.trim(), mcpAuthorization.trim(),
            ...selectedConnections.map((item) => item.grant.authorization.trim()),],
          saveResponse: saveResponse,
          sensitivePromptParts: [
            task,
            agent.instructions,
            if (includeDocument) documentText,
          ],
        );
      }
      if (!mounted) return;
      setState(() {
        _busy = false;
        _activeCancellation = null;
        switch (result.status) {
          case LocalAgentRunStatus.completed:
            if (!_memoryScopeMatches(runScope) ||
                (memoryScope != null && !_memoryScopeMatches(memoryScope)) ||
                (skillScope != null && !_skillScopeMatches(skillScope)) ||
                (catalogRun && (connectionScope == null ||
                  !_connectionScopeMatches(connectionScope, selectedAgent.id)))) {
              _statusKey = 'agentRunner.workspaceChanged';
              break;
            }
            _output = result.text;
            _restrictedOutputScope = runScope;
            _historyOutputPage = 0;
            _statusKey = 'agentRunner.responseReady';
            break;
          case LocalAgentRunStatus.rejected:
            _statusKey = result.httpStatus == null
                ? 'agentRunner.requestRejected'
                : 'agentRunner.requestRejectedStatus';
            final httpStatus = result.httpStatus;
            _statusArguments =
                httpStatus == null ? null : [httpStatus.toString()];
            break;
          case LocalAgentRunStatus.permissionRejected:
            _statusKey = result.inspectBeforeNextRun
                ? 'agentRunner.toolNotAllowedAfterApproval'
                : 'agentRunner.toolNotAllowed';
            _runIsUncertain = result.inspectBeforeNextRun;
            break;
          case LocalAgentRunStatus.uncertain:
            _statusKey = 'agentRunner.requestUncertain';
            _statusArguments = [result.operationId];
            _runIsUncertain = true;
            break;
          case LocalAgentRunStatus.cancelled:
            _statusKey = 'agentRunner.runCancelled';
            break;
          case LocalAgentRunStatus.approvalCancelled:
            _statusKey = result.inspectBeforeNextRun
                ? 'agentRunner.approvalCancelledAfterApproval'
                : 'agentRunner.approvalCancelled';
            _runIsUncertain = result.inspectBeforeNextRun;
            break;
          case LocalAgentRunStatus.approvalLimit:
            _statusKey = result.inspectBeforeNextRun
                ? 'agentRunner.approvalLimitAfterApproval'
                : 'agentRunner.approvalLimit';
            _runIsUncertain = result.inspectBeforeNextRun;
            break;
        }
      });
    } catch (_) {
      final providerMayHaveReceivedRequest = cancellation.mayHaveReachedProvider;
      if (mounted) setState(() => _activeCancellation = null);
      final result = LocalAgentRunResult(
        operationId: cancellation.operationId,
        status: providerMayHaveReceivedRequest
            ? LocalAgentRunStatus.uncertain
            : LocalAgentRunStatus.rejected,
      );
      if (_memoryScopeMatches(runScope)) {
        await _recordRun(
          agent,
          result,
          task: task,
          includedDocument: includeDocument,
          knownSecrets: [apiKey.trim(), mcpAuthorization.trim()],
        );
      }
      if (mounted) {
        setState(() {
          _busy = false;
          _activeCancellation = null;
          _statusKey = providerMayHaveReceivedRequest
              ? 'agentRunner.requestUncertainNoId'
              : 'agentRunner.requestFailedBeforeSend';
          _statusArguments = null;
          _runIsUncertain = providerMayHaveReceivedRequest;
        });
      }
    }
  }

  void _finishRunBeforeRequest(String statusKey) {
    if (!mounted) return;
    setState(() {
      _busy = false;
      _activeCancellation = null;
      _statusKey = statusKey;
      _statusArguments = null;
    });
  }

  Future<void> _finishPreflightCancellation(
    LocalAgentDefinition agent,
    LocalAgentRunCancellation cancellation,
    String task,
    bool includedDocument,
  ) async {
    if (mounted) setState(() => _activeCancellation = null);
    final result = LocalAgentRunResult(
      operationId: cancellation.operationId,
      status: LocalAgentRunStatus.cancelled,
    );
    await _recordRun(
      agent,
      result,
      task: task,
      includedDocument: includedDocument,
    );
    if (!mounted) return;
    setState(() {
      _busy = false;
      _activeCancellation = null;
      _statusKey = 'agentRunner.runCancelled';
      _statusArguments = null;
    });
  }

  Future<bool?> _approveMcpCall(LocalAgentMcpApproval approval, {required String endpoint}) async {
    if (!_isCurrentWorkspace()) return null;
    if (_includeDocument && !await _canReadCurrentPage()) return null;
    if (!_isCurrentWorkspace() || _activeCancellation?.isCancelled != false) {
      return null;
    }
    final rawArguments = approval.arguments;
    Object? parsedArguments = rawArguments;
    if (rawArguments is String) {
      try {
        parsedArguments = jsonDecode(rawArguments);
      } catch (_) {
        parsedArguments = rawArguments;
      }
    }
    final arguments = const JsonEncoder.withIndent('  ').convert(parsedArguments);
    final decision = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (dialogContext) => AlertDialog(
        title: Text('agentRunner.approvalTitle'.tr()),
        content: SizedBox(
          width: 560,
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  'agentRunner.approvalServer'.tr(args: [approval.serverLabel]),
                ),
                SelectableText(endpoint),
                const SizedBox(height: 8),
                Text('agentRunner.approvalTool'.tr(args: [approval.toolName])),
                const SizedBox(height: 12),
                SelectableText(arguments),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text('agentRunner.deny'.tr()),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text('agentRunner.approve'.tr()),
          ),
        ],
      ),
    );
    if (!_isCurrentWorkspace()) return null;
    if (_includeDocument && !await _canReadCurrentPage()) return null;
    if (!_isCurrentWorkspace() || _activeCancellation?.isCancelled != false) {
      return null;
    }
    return decision;
  }

  Future<void> _insertOutput() async {
    if (_output.isEmpty || !_canShowOutput ||
        _busy ||
        _historyMutationBusy ||
        _insertIsUncertain ||
        _insertAccepted ||
        _historyOutputIsTruncated || _runIsUncertain) {
      return;
    }
    if (!_hasOpenDocument() || !widget.editorState.editable) {
      setState(() => _insertStatusKey = 'agentRunner.insertRejected');
      return;
    }
    setState(() => _busy = true);
    ChatInsertResult result;
    try {
      result = await ChatEditDocumentService.addMessagesToPage(
        widget.documentBloc.documentId,
        [
          TextMessage(
            id: nanoid(),
            text: _output,
            author: const User(id: 'openai-agent'),
            createdAt: DateTime.now(),
          ),
        ],
      );
    } catch (_) {
      if (mounted) {
        setState(() {
          _busy = false;
          _insertStatusKey = 'agentRunner.insertUncertain';
          _insertIsUncertain = true;
        });
      }
      return;
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      switch (result) {
        case ChatInsertResult.accepted:
          _insertStatusKey = 'agentRunner.insertAccepted';
          _insertAccepted = true;
          break;
        case ChatInsertResult.rejected:
          _insertStatusKey = 'agentRunner.insertRejected';
          break;
        case ChatInsertResult.uncertain:
          _insertStatusKey = 'agentRunner.insertUncertain';
          _insertIsUncertain = true;
          break;
      }
    });
  }

  void _setStatus(String key) {
    if (mounted) {
      setState(() {
        _statusKey = key;
        _statusArguments = null;
      });
    }
  }

  void _acknowledgeUncertainOutcome() {
    setState(() {
      if (_insertIsUncertain) {
        _output = '';
        _restrictedOutputScope = null;
        _historyOutputId = null;
        _historyOutputPage = 0;
      }
      _confirmDataDisclosure = false;
      _saveResponseInHistory = false;
      _runIsUncertain = false;
      _insertIsUncertain = false;
      _statusKey = 'agentRunner.uncertainAcknowledged';
      _statusArguments = null;
      if (_insertStatusKey == 'agentRunner.insertUncertain') {
        _insertStatusKey = 'agentRunner.insertAcknowledged';
      }
    });
  }

  Widget _field(
    TextEditingController controller,
    String label, {
    int minLines = 1,
    int maxLines = 1,
    bool obscure = false,
    String? hint,
    ValueChanged<String>? onChanged,
  }) {
    return TextField(
      controller: controller,
      enabled: !_busy &&
          !_historyMutationBusy &&
          _agentStoreLoaded &&
          !_agentStoreFailed,
      obscureText: obscure,
      minLines: minLines,
      maxLines: maxLines,
      textAlign: TextAlign.start,
      onChanged: (value) {
        setState(() => _confirmDataDisclosure = false);
        onChanged?.call(value);
      },
      decoration: InputDecoration(
        labelText: label.tr(),
        hintText: hint?.tr(),
        border: const OutlineInputBorder(),
        isDense: true,
      ),
    );
  }

  Future<bool> _confirmHistoryAction({
    required String titleKey,
    required String bodyKey,
    List<String> bodyArguments = const [],
  }) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) {
        final colorScheme = Theme.of(dialogContext).colorScheme;
        return AlertDialog(
          title: Text(titleKey.tr()),
          content: Text(bodyKey.tr(args: bodyArguments)),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: Text('agentRunner.historyCancel'.tr()),
            ),
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: colorScheme.error,
                foregroundColor: colorScheme.onError,
              ),
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: Text('agentRunner.historyDelete'.tr()),
            ),
          ],
        );
      },
    );
    return confirmed == true;
  }

  Future<void> _deleteHistoryEntry(LocalAgentRunHistoryEntry entry) async {
    if (_busy || _historyMutationBusy || !_historyLoaded || _historyLoadFailed) {
      return;
    }
    final confirmed = await _confirmHistoryAction(
      titleKey: 'agentRunner.historyDeleteConfirmTitle',
      bodyKey: 'agentRunner.historyDeleteConfirmBody',
    );
    if (!confirmed || !mounted) return;
    setState(() {
      _historyMutationBusy = true;
      _historyMutationStatusKey = null;
    });
    try {
      final history = await _historyStore.deleteEntry(
        widget.workspaceId,
        agentId: entry.agentId,
        operationId: entry.operationId,
      );
      if (!mounted) return;
      setState(() {
        _runHistory = history;
        _ephemeralRunInputs.remove(entry.operationId);
        _historyMutationBusy = false;
        _historyMutationStatusKey = 'agentRunner.historyEntryDeleted';
        if (_historyOutputId == entry.operationId) {
          _historyOutputId = null;
          _output = '';
          _restrictedOutputScope = null;
          _historyOutputPage = 0;
          _insertStatusKey = null;
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _historyMutationBusy = false;
        _historyMutationStatusKey = 'agentRunner.historyDeleteFailed';
      });
    }
  }

  Future<void> _clearSelectedAgentHistory() async {
    final agentId = _selectedAgentId;
    if (agentId == null ||
        _busy ||
        _historyMutationBusy ||
        !_historyLoaded ||
        _historyLoadFailed) {
      return;
    }
    final agent = _agents.where((item) => item.id == agentId).firstOrNull;
    final agentName = agent?.name ?? 'agentRunner.historyAgentUnavailable'.tr();
    final confirmed = await _confirmHistoryAction(
      titleKey: 'agentRunner.historyClearConfirmTitle',
      bodyKey: 'agentRunner.historyClearConfirmBody',
      bodyArguments: [agentName],
    );
    if (!confirmed || !mounted) return;
    setState(() {
      _historyMutationBusy = true;
      _historyMutationStatusKey = null;
    });
    try {
      final history = await _historyStore.deleteAgentEntries(
        widget.workspaceId,
        agentId: agentId,
      );
      if (!mounted) return;
      final removedOperationIds = _runHistory
          .where((entry) => entry.agentId == agentId)
          .map((entry) => entry.operationId)
          .toSet();
      setState(() {
        _runHistory = history;
        _ephemeralRunInputs.removeWhere(
          (operationId, _) => removedOperationIds.contains(operationId),
        );
        _historyMutationBusy = false;
        _historyMutationStatusKey = 'agentRunner.historyAgentCleared';
        if (removedOperationIds.contains(_historyOutputId)) {
          _historyOutputId = null;
          _output = '';
          _restrictedOutputScope = null;
          _historyOutputPage = 0;
          _insertStatusKey = null;
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _historyMutationBusy = false;
        _historyMutationStatusKey = 'agentRunner.historyClearFailed';
      });
    }
  }

  String _historyAgentName(LocalAgentRunHistoryEntry entry) {
    final currentAgent =
        _agents.where((agent) => agent.id == entry.agentId).firstOrNull;
    if (currentAgent != null) return currentAgent.name;
    return 'agentRunner.historyAgentUnavailable'.tr();
  }

  Widget _buildRunHistory(AppFlowyThemeData theme) {
    final spacing = theme.spacing;
    final colorScheme = Theme.of(context).colorScheme;
    final history = _runHistory
        .where((entry) =>
            _selectedAgentId == null || entry.agentId == _selectedAgentId,)
        .toList(growable: false);
    final visibleHistory = _showAllHistory ? history : history.take(12).toList();
    final materialLocalizations = MaterialLocalizations.of(context);

    return Card(
      child: Padding(
        padding: EdgeInsets.all(spacing.m),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'agentRunner.runHistory'.tr(),
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                ),
                if (_selectedAgentId != null && history.isNotEmpty)
                  IconButton(
                    tooltip: 'agentRunner.historyClearAgent'.tr(),
                    onPressed: _busy ||
                            _historyMutationBusy ||
                            !_historyLoaded ||
                            _historyLoadFailed
                        ? null
                        : _clearSelectedAgentHistory,
                    icon: Icon(
                      Icons.delete_sweep_outlined,
                      color: colorScheme.error,
                    ),
                  ),
                Text(
                  history.length.toString(),
                  style: Theme.of(context).textTheme.labelMedium?.copyWith(
                        color: colorScheme.onSurfaceVariant,
                      ),
                ),
              ],
            ),
            SizedBox(height: spacing.xs),
            Text(
              'agentRunner.runHistoryLocalOnly'.tr(),
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: colorScheme.onSurfaceVariant,
                  ),
            ),
            if (_historySaveFailed) ...[
              SizedBox(height: spacing.s),
              Text(
                'agentRunner.historySaveFailed'.tr(),
                style: TextStyle(color: colorScheme.error),
              ),
            ],
            if (!_historyLoaded) ...[
              SizedBox(height: spacing.s),
              const LinearProgressIndicator(minHeight: 2),
            ] else if (_historyLoadFailed) ...[
              SizedBox(height: spacing.s),
              Text(
                'agentRunner.historyLoadFailed'.tr(),
                style: TextStyle(color: colorScheme.error),
              ),
            ] else if (history.isEmpty) ...[
              SizedBox(height: spacing.s),
              Text(
                'agentRunner.historyEmpty'.tr(),
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      color: colorScheme.onSurfaceVariant,
                    ),
              ),
            ] else ...[
              SizedBox(height: spacing.xs),
              for (final entry in visibleHistory) ...[
                const Divider(height: 1),
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.symmetric(horizontal: spacing.xs),
                  selected: _historyOutputId == entry.operationId,
                  title: Text(_historyAgentName(entry)),
                  subtitle: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${materialLocalizations.formatShortDate(entry.createdAt.toLocal())} · '
                        '${materialLocalizations.formatTimeOfDay(TimeOfDay.fromDateTime(entry.createdAt.toLocal()))}',
                      ),
                      Text(_historyStatusKey(entry.status).tr()),
                    ],
                  ),
                  onTap: entry.output.isEmpty || _busy ||
                          _historyMutationBusy || _runIsUncertain ||
                          _insertIsUncertain
                      ? null
                      : () => _openHistoryOutput(entry),
                  trailing: PopupMenuButton<String>(
                    tooltip: 'agentRunner.historyMoreActions'.tr(),
                    enabled: !_busy &&
                        !_historyMutationBusy &&
                        _historyLoaded &&
                        !_historyLoadFailed,
                    onSelected: (action) {
                      if (action == 'open') {
                        _openHistoryOutput(entry);
                      } else if (action == 'retry') {
                        _retryHistoryEntry(entry);
                      } else if (action == 'delete') {
                        _deleteHistoryEntry(entry);
                      }
                    },
                    itemBuilder: (context) => [
                      PopupMenuItem(
                        value: 'open',
                        enabled: entry.output.isNotEmpty &&
                            !_runIsUncertain && !_insertIsUncertain,
                        child: Text('agentRunner.openOutput'.tr()),
                      ),
                      PopupMenuItem(
                        value: 'retry',
                        enabled: !_runIsUncertain && !_insertIsUncertain,
                        child: Text('agentRunner.retry'.tr()),
                      ),
                      PopupMenuItem(
                        value: 'delete',
                        child: Text('agentRunner.historyDelete'.tr()),
                      ),
                    ],
                  ),
                ),
              ],
              if (history.length > 12)
                Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: TextButton(
                    onPressed: () => setState(
                      () => _showAllHistory = !_showAllHistory,
                    ),
                    child: Text(
                      (_showAllHistory
                              ? 'agentRunner.historyShowLess'
                              : 'agentRunner.historyShowMore')
                          .tr(),
                    ),
                  ),
                ),
            ],
            if (_historyMutationBusy) ...[
              SizedBox(height: spacing.s),
              const LinearProgressIndicator(minHeight: 2),
            ],
            if (_historyMutationStatusKey != null) ...[
              SizedBox(height: spacing.s),
              Text(
                _historyMutationStatusKey!.tr(),
                style: TextStyle(
                  color: _historyMutationStatusKey!.contains('Failed')
                      ? colorScheme.error
                      : colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    final spacing = theme.spacing;
    final colorScheme = Theme.of(context).colorScheme;
    final selectedAgent = _selectedAgentId == null
        ? null
        : _agents.where((item) => item.id == _selectedAgentId).firstOrNull;
    final hasCatalog = _selectedConnections.isNotEmpty;
    final hasMcp = _serverUrl.text.trim().isNotEmpty || hasCatalog;
    final hasSkill = _skill != null;
    // Rebuild on account/workspace changes and never show another scope's note.
    context.watch<UserWorkspaceBloc?>();
    final memoryScope = _loadedMemoryScope;
    final memoryVisible = memoryScope != null &&
        _memoryScopeMatches(memoryScope) && (_memoryNote?.isNotEmpty ?? false);

    return Dialog(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 720, maxHeight: 760),
        child: Padding(
          padding: EdgeInsets.all(spacing.l),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'agentRunner.title'.tr(),
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                  ),
                  IconButton(
                    tooltip: 'agentRunner.close'.tr(),
                    onPressed: _busy ? null : () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
              SizedBox(height: spacing.s),
              if (!_agentStoreLoaded && !_agentStoreFailed)
                const LinearProgressIndicator(minHeight: 2),
              Expanded(
                child: ListView(
                  children: [
                    if (_agents.isNotEmpty)
                      DropdownButtonFormField<String>(
                        value: selectedAgent?.id,
                        decoration: InputDecoration(
                          labelText: 'agentRunner.chooseAgent'.tr(),
                          border: const OutlineInputBorder(),
                          isDense: true,
                        ),
                        items: _agents
                            .map((agent) => DropdownMenuItem(
                                  value: agent.id,
                                  child: Text(agent.name),
                                ),)
                            .toList(),
                        onChanged: _busy ||
                                _historyMutationBusy ||
                                _runIsUncertain ||
                                _insertIsUncertain
                            ? null
                            : _selectAgent,
                      ),
                    if (_agents.isNotEmpty) SizedBox(height: spacing.m),
                    Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: OutlinedButton.icon(
                        onPressed: _busy || _historyMutationBusy ||
                                _runIsUncertain || _insertIsUncertain ||
                                !_agentStoreLoaded || _agentStoreFailed
                            ? null : _chooseTemplate,
                        icon: const Icon(Icons.library_books_outlined),
                        label: Text('agentRunner.templateLibrary'.tr()),
                      ),
                    ),
                    if (!kIsWeb && selectedAgent != null &&
                        context.read<UserWorkspaceBloc?>()?.state.currentWorkspace?.workspaceType == WorkspaceTypePB.LocalW)
                      Align(alignment: AlignmentDirectional.centerStart,
                        child: OutlinedButton.icon(
                          onPressed: _busy || _historyMutationBusy || _runIsUncertain || _insertIsUncertain
                              ? null : _openPipeline,
                          icon: const Icon(Icons.account_tree_outlined),
                          label: Text('agentPipeline.title'.tr()),
                        ),),
                    if (!kIsWeb)
                      Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: OutlinedButton.icon(
                          onPressed: _busy || _historyMutationBusy ||
                                  _runIsUncertain || _insertIsUncertain ||
                                  !_isCurrentWorkspace()
                              ? null : _openPublicResearch,
                          icon: const Icon(Icons.travel_explore),
                          label: Text('agentWeb.title'.tr()),
                        ),
                      ),
                    SizedBox(height: spacing.s),
                    Row(
                      children: [
                        Expanded(child: _field(_name, 'agentRunner.name')),
                        SizedBox(width: spacing.s),
                        IconButton(
                          tooltip: 'agentRunner.newAgent'.tr(),
                          onPressed: _busy ||
                                  _historyMutationBusy ||
                                  !_agentStoreLoaded ||
                                  _agentStoreFailed ||
                                  _runIsUncertain ||
                                  _insertIsUncertain
                              ? null
                              : _newAgent,
                          icon: const Icon(Icons.add),
                        ),
                        IconButton(
                          tooltip: 'agentRunner.deleteAgent'.tr(),
                          onPressed: _busy ||
                                  _historyMutationBusy ||
                                  !_agentStoreLoaded ||
                                  _agentStoreFailed ||
                                  _runIsUncertain ||
                                  _insertIsUncertain ||
                                  _selectedAgentId == null
                              ? null
                              : _deleteAgent,
                          icon: const Icon(Icons.delete_outline),
                        ),
                      ],
                    ),
                    SizedBox(height: spacing.m),
                    _field(
                      _instructions,
                      'agentRunner.instructions',
                      minLines: 2,
                      maxLines: 4,
                    ),
                    SizedBox(height: spacing.xs),
                    Text(
                      'agentRunner.instructionsLocalStorage'.tr(),
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: colorScheme.onSurfaceVariant,
                          ),
                    ),
                    SizedBox(height: spacing.m),
                    _field(_model, 'agentRunner.model'),
                    SizedBox(height: spacing.xs),
                    Text(
                      'agentRunner.modelAvailabilityHint'.tr(),
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: colorScheme.onSurfaceVariant,
                          ),
                    ),
                    SizedBox(height: spacing.m),
                    Text(
                      'agentRunner.mcpSection'.tr(),
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    SizedBox(height: spacing.s),
                    if (!kIsWeb && selectedAgent != null) ...[
                      Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: OutlinedButton.icon(
                          onPressed: _busy || _historyMutationBusy ||
                                  _runIsUncertain || _insertIsUncertain
                              ? null : _manageConnections,
                          icon: const Icon(Icons.hub_outlined),
                          label: Text('agentConnections.title'.tr()),
                        ),
                      ),
                      if (hasCatalog) ...[
                        Text('agentConnections.overrideHint'.tr()),
                        if (_connectionScope != null &&
                            _connectionScopeMatches(_connectionScope!, _selectedAgentId))
                          for (final item in _selectedConnections)
                            Text('${item.connection.label} · ${item.connection.url}\n'
                                '${item.connection.allowedTools.join(', ')}'),
                        TextButton(onPressed: _busy ? null : () => setState(_clearConnectionSelection),
                          child: Text('agentConnections.disconnectRun'.tr()),),
                      ],
                    ],
                    _field(_serverLabel, 'agentRunner.serverLabel'),
                    SizedBox(height: spacing.s),
                    _field(
                      _serverUrl,
                      'agentRunner.serverUrl',
                      onChanged: _onServerUrlChanged,
                    ),
                    SizedBox(height: spacing.s),
                    _field(
                      _allowedTools,
                      'agentRunner.allowedTools',
                      hint: 'agentRunner.allowedToolsHint',
                    ),
                    if (hasMcp && !hasCatalog && !kIsWeb) ...[
                      SizedBox(height: spacing.s),
                      _field(
                        _mcpAuthorization,
                        'agentRunner.mcpAuthorization',
                        obscure: true,
                      ),
                    ],
                    SizedBox(height: spacing.m),
                    _field(
                      _task,
                      'agentRunner.task',
                      minLines: 2,
                      maxLines: 4,
                    ),
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      value: _includeDocument,
                      controlAffinity: ListTileControlAffinity.leading,
                      title: Text('agentRunner.includeDocument'.tr()),
                      subtitle: Text('agentRunner.currentDocumentOnly'.tr()),
                      onChanged: _busy || _historyMutationBusy
                          ? null
                          : (value) => setState(
                                () {
                                   _includeDocument = value ?? false;
                                   _confirmDataDisclosure = false;
                                 },
                              ),
                    ),
                    if (!kIsWeb && selectedAgent != null) ...[
                      if (context.read<UserWorkspaceBloc?>()?.state.currentWorkspace?.workspaceType == WorkspaceTypePB.LocalW) ...[
                        Align(alignment: AlignmentDirectional.centerStart,
                          child: OutlinedButton.icon(
                            onPressed: _busy || _historyMutationBusy || hasMcp ||
                                _runIsUncertain || _insertIsUncertain ? null : _chooseSkill,
                            icon: const Icon(Icons.auto_awesome_outlined),
                            label: Text('agentSkill.select'.tr()),
                          ),),
                        if (hasSkill && _skillScope != null && _skillScopeMatches(_skillScope!)) ...[
                          Text('agentSkill.preview'.tr()),
                          Text(_skill!.name),
                          SelectableText(_skill!.instructions),
                          TextButton(onPressed: _busy ? null : () => setState(_clearSkill),
                            child: Text('agentSkill.clear'.tr()),),
                        ],
                      ],
                      Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: OutlinedButton.icon(
                          onPressed: _busy || _historyMutationBusy ||
                                  _runIsUncertain || _insertIsUncertain
                              ? null : _manageMemory,
                          icon: const Icon(Icons.psychology_outlined),
                          label: Text('agentMemory.manage'.tr()),
                        ),
                      ),
                      if (memoryVisible) ...[
                        Text('agentMemory.exactPreview'.tr()),
                        SelectableText(_memoryNote!),
                        CheckboxListTile(
                          contentPadding: EdgeInsets.zero,
                          value: _includeMemory && !hasMcp,
                          title: Text('agentMemory.include'.tr()),
                          subtitle: Text('agentMemory.includeHint'.tr()),
                          onChanged: _busy || _historyMutationBusy || hasMcp || hasSkill
                              ? null
                              : (value) => setState(() {
                                  _includeMemory = value ?? false;
                                  _confirmDataDisclosure = false;
                                  if (_includeMemory) _saveResponseInHistory = false;
                                }),
                        ),
                      ],
                      if (hasMcp) Text('agentMemory.mcpDisabled'.tr()),
                    ],
                    if (!kIsWeb) ...[
                      _field(_apiKey, 'agentRunner.apiKey', obscure: true),
                      Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: TextButton(
                          onPressed:
                              _busy || _historyMutationBusy ? null : _openApiKeys,
                          child: Text('agentRunner.getApiKey'.tr()),
                        ),
                      ),
                    ],
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      value: _confirmDataDisclosure,
                      controlAffinity: ListTileControlAffinity.leading,
                      title: Text('agentRunner.disclosure'.tr()),
                      subtitle: Text('agentRunner.billing'.tr()),
                      onChanged: _busy || _historyMutationBusy
                          ? null
                          : (value) => setState(
                                () => _confirmDataDisclosure = value ?? false,
                              ),
                    ),
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      value: _saveResponseInHistory && !_includeMemory && !hasCatalog && !hasSkill,
                      controlAffinity: ListTileControlAffinity.leading,
                      title: Text('agentRunner.saveResponseInHistory'.tr()),
                      subtitle: Text('agentRunner.saveResponseInHistoryHint'.tr()),
                      onChanged: _busy || _historyMutationBusy || _includeMemory || hasCatalog || hasSkill
                          ? null
                          : (value) => setState(
                                () => _saveResponseInHistory = value ?? false,
                              ),
                    ),
                    if (kIsWeb)
                      Text(
                        'agentRunner.webUnsupported'.tr(),
                        style: TextStyle(color: colorScheme.error),
                      ),
                    if (_statusKey != null) ...[
                      SizedBox(height: spacing.s),
                      Text(
                        _statusKey!.tr(args: _statusArguments),
                        style: TextStyle(
                          color: _runIsUncertain ? colorScheme.error : null,
                        ),
                      ),
                    ],
                    if (_runIsUncertain || _insertIsUncertain) ...[
                      SizedBox(height: spacing.s),
                      OutlinedButton(
                        onPressed: _busy ? null : _acknowledgeUncertainOutcome,
                        child: Text('agentRunner.inspectBeforeContinue'.tr()),
                      ),
                    ],
                    if (_output.isNotEmpty && _canShowOutput) ...[
                      SizedBox(height: spacing.m),
                      Text(
                        'agentRunner.preview'.tr(),
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      SizedBox(height: spacing.s),
                      Container(
                        padding: EdgeInsets.all(spacing.m),
                        decoration: BoxDecoration(
                          color: colorScheme.surfaceContainerHighest,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: SelectableText(_visibleOutputPage),
                      ),
                      if (_outputPageCount > 1) ...[
                        SizedBox(height: spacing.xs),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            IconButton(
                              tooltip: 'agentRunner.historyPreviousOutputPage'
                                  .tr(),
                              onPressed: _historyOutputPage == 0
                                  ? null
                                  : () => setState(
                                        () => _historyOutputPage--,
                                      ),
                              icon: const Icon(Icons.arrow_back),
                            ),
                            Text(
                              'agentRunner.historyOutputPage'.tr(args: [
                                (_historyOutputPage + 1).toString(),
                                _outputPageCount.toString(),
                              ],),
                            ),
                            IconButton(
                              tooltip:
                                  'agentRunner.historyNextOutputPage'.tr(),
                              onPressed:
                                  _historyOutputPage + 1 >= _outputPageCount
                                      ? null
                                      : () => setState(
                                            () => _historyOutputPage++,
                                          ),
                              icon: const Icon(Icons.arrow_forward),
                            ),
                          ],
                        ),
                      ],
                      if (_historyOutputIsTruncated) ...[
                        SizedBox(height: spacing.xs),
                        Text(
                          'agentRunner.historyOutputTruncated'.tr(),
                          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                                color: colorScheme.onSurfaceVariant,
                              ),
                        ),
                        SizedBox(height: spacing.xs),
                        Text(
                          'agentRunner.historyTruncatedCannotInsert'.tr(),
                          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                                color: colorScheme.error,
                              ),
                        ),
                      ],
                      SizedBox(height: spacing.s),
                      FilledButton.tonalIcon(
                        onPressed: _busy ||
                                _insertIsUncertain ||
                                _insertAccepted || _runIsUncertain ||
                                _historyOutputIsTruncated
                            ? null
                            : _insertOutput,
                        icon: const Icon(Icons.post_add_outlined),
                        label: Text('agentRunner.insert'.tr()),
                      ),
                      if (_insertStatusKey != null) ...[
                        SizedBox(height: spacing.s),
                        Text(
                          _insertStatusKey!.tr(),
                          style: TextStyle(
                            color: _insertIsUncertain
                                ? colorScheme.error
                                : colorScheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ],
                    SizedBox(height: spacing.m),
                    _buildRunHistory(theme),
                  ],
                ),
              ),
              SizedBox(height: spacing.m),
              Wrap(
                alignment: WrapAlignment.end,
                spacing: spacing.s,
                runSpacing: spacing.s,
                children: [
                  if (_activeCancellation != null &&
                      !_activeCancellation!.isCancelled)
                    OutlinedButton.icon(
                      onPressed: _cancelActiveRun,
                      icon: const Icon(Icons.stop_circle_outlined),
                      label: Text('agentRunner.cancelRun'.tr()),
                    ),
                  OutlinedButton(
                    onPressed: _busy ||
                            _historyMutationBusy ||
                            !_agentStoreLoaded ||
                            _agentStoreFailed
                        ? null
                        : _saveAgent,
                    child: Text('agentRunner.save'.tr()),
                  ),
                  FilledButton.icon(
                    onPressed: _busy ||
                            _historyMutationBusy ||
                            kIsWeb ||
                            !_agentStoreLoaded ||
                            _agentStoreFailed ||
                            _selectedAgentId == null ||
                            !_confirmDataDisclosure ||
                            _runIsUncertain ||
                            _insertIsUncertain
                        ? null
                        : _runAgent,
                    icon: _busy
                        ? const SizedBox.square(
                            dimension: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.play_arrow),
                    label: Text(
                      _busy
                          ? 'agentRunner.running'.tr()
                          : 'agentRunner.run'.tr(),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _EphemeralRunInput {
  const _EphemeralRunInput({
    required this.task,
    required this.includedDocument,
  });

  final String task;
  final bool includedDocument;
}


class _AgentMemoryNoteDialog extends StatefulWidget {
  const _AgentMemoryNoteDialog({required this.initialNote, required this.stillValid});
  final String initialNote;
  final bool Function() stillValid;

  @override
  State<_AgentMemoryNoteDialog> createState() => _AgentMemoryNoteDialogState();
}

class _AgentMemoryNoteDialogState extends State<_AgentMemoryNoteDialog> {
  late final TextEditingController _note =
      TextEditingController(text: widget.initialNote);

  @override
  void dispose() {
    _note.clear();
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    context.watch<UserWorkspaceBloc?>();
    if (!widget.stillValid()) {
      return AlertDialog(
        title: Text('agentMemory.manage'.tr()),
        content: Text('agentMemory.unavailable'.tr()),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text('agentRunner.close'.tr()),
          ),
        ],
      );
    }
    return AlertDialog(
    title: Text('agentMemory.manage'.tr()),
    content: SizedBox(
      width: 480,
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('agentMemory.storageHint'.tr()),
            const SizedBox(height: 12),
            TextField(
              controller: _note,
              maxLength: maxLocalAgentMemoryCharacters,
              minLines: 4,
              maxLines: 10,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                labelText: 'agentMemory.notes'.tr(),
                border: const OutlineInputBorder(),
              ),
            ),
            Text('agentMemory.clearHint'.tr()),
          ],
        ),
      ),
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: Text('agentRunner.cancel'.tr()),
      ),
      TextButton(
        onPressed: _note.text.isEmpty ? null : () => setState(_note.clear),
        child: Text('agentMemory.clearDraft'.tr()),
      ),
      FilledButton(
        onPressed: isValidLocalAgentMemory(_note.text)
            ? () {
                if (widget.stillValid()) Navigator.pop(context, _note.text);
              } : null,
        child: Text('agentMemory.save'.tr()),
      ),
    ],
    );
  }
}
