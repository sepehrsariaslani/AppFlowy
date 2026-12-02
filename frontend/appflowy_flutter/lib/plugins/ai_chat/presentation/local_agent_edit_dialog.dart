import 'dart:async';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_edit_target.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:appflowy/plugins/ai_chat/presentation/local_agent_runner_dialog.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/protobuf.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:nanoid/nanoid.dart';

class LocalAgentEditDialog extends StatefulWidget {
  const LocalAgentEditDialog({
    super.key,
    required this.hostContext,
    required this.documentBloc,
    required this.editorState,
    required this.workspaceId,
    required this.target,
  });

  final BuildContext hostContext;
  final DocumentBloc documentBloc;
  final EditorState editorState;
  final String workspaceId;
  final LocalAgentEditTarget target;

  static Future<void> show(
    BuildContext context, {
    required DocumentBloc documentBloc,
    required EditorState editorState,
  }) async {
    final target = LocalAgentEditTarget.capture(editorState);
    if (target == null) {
      showToastNotification(message: 'agentEdit.unsupportedTarget'.tr());
      return;
    }
    final workspaceId = context
        .read<UserWorkspaceBloc?>()
        ?.state
        .currentWorkspace
        ?.workspaceId;
    if (workspaceId == null || workspaceId.isEmpty || !context.mounted) {
      showToastNotification(message: 'agentEdit.workspaceUnavailable'.tr());
      return;
    }
    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (dialogContext) => Directionality(
        textDirection: Directionality.of(context),
        child: LocalAgentEditDialog(
          hostContext: context,
          documentBloc: documentBloc,
          editorState: editorState,
          workspaceId: workspaceId,
          target: target,
        ),
      ),
    );
  }

  @override
  State<LocalAgentEditDialog> createState() => _LocalAgentEditDialogState();
}

class _LocalAgentEditDialogState extends State<LocalAgentEditDialog> {
  static const _maxContextCharacters = 30000;

  final _agentStore = const LocalAgentDefinitionStore();
  final _runtime = const LocalAgentRuntime();
  final _request = TextEditingController();
  final _apiKey = TextEditingController();

  List<LocalAgentDefinition> _agents = const [];
  String? _selectedAgentId;
  bool _agentsLoaded = false;
  bool _agentsFailed = false;
  bool _includeParagraphContext = false;
  bool _confirmDisclosure = false;
  bool _busy = false;
  bool _uncertain = false;
  bool _applied = false;
  String? _statusKey;
  String _output = '';
  LocalAgentRunCancellation? _cancellation;

  LocalAgentDefinition? get _selectedAgent =>
      _agents.where((agent) => agent.id == _selectedAgentId).firstOrNull;

  @override
  void initState() {
    super.initState();
    _loadAgents();
  }

  @override
  void dispose() {
    _cancellation?.cancel();
    _apiKey.clear();
    _request.clear();
    _apiKey.dispose();
    _request.dispose();
    super.dispose();
  }

  Future<void> _loadAgents() async {
    try {
      final agents = await _agentStore.load(widget.workspaceId);
      if (!mounted) return;
      setState(() {
        _agents = agents;
        _agentsLoaded = true;
        _selectedAgentId = agents.firstOrNull?.id;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _agentsLoaded = true;
        _agentsFailed = true;
        _statusKey = 'agentEdit.agentLoadFailed';
      });
    }
  }

  Future<bool> _canEditDocument() async {
    if (widget.documentBloc.isClosing ||
        widget.editorState.isDisposed ||
        !widget.editorState.editable) {
      return false;
    }
    final activeWorkspace = context
        .read<UserWorkspaceBloc?>()
        ?.state
        .currentWorkspace
        ?.workspaceId;
    if (activeWorkspace != widget.workspaceId) return false;

    try {
      final view = (await ViewBackendService.getView(
        widget.documentBloc.documentId,
      ))
          .toNullable();
      if (view == null || view.isLocked || !view.layout.isDocumentView) {
        return false;
      }
      final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
        widget.documentBloc.documentId,
        failOnLookupError: true,
      );
      if (widget.documentBloc.isClosing ||
          widget.editorState.isDisposed ||
          !widget.editorState.editable) {
        return false;
      }
      return access.fold(
        (level) => level == ShareAccessLevel.fullAccess ||
            level == ShareAccessLevel.readAndWrite,
        (_) => false,
      );
    } catch (_) {
      return false;
    }
  }

  String _contextForRequest() => widget.target.contextForRequest(
        includeParagraphContext: _includeParagraphContext,
      );

  Future<void> _runEdit() async {
    if (_busy ||
        _uncertain ||
        !_confirmDisclosure ||
        !_agentsLoaded ||
        _agentsFailed) {
      return;
    }
    final agent = _selectedAgent;
    final request = _request.text.trim();
    if (agent == null) {
      _setStatus('agentEdit.agentRequired');
      return;
    }
    if (agent.instructions.trim().isEmpty || agent.model.trim().isEmpty) {
      _setStatus('agentEdit.agentDefinitionInvalid');
      return;
    }
    if (request.isEmpty) {
      _setStatus('agentEdit.requestRequired');
      return;
    }
    if (_apiKey.text.trim().isEmpty) {
      _setStatus('agentEdit.apiKeyRequired');
      return;
    }
    if (kIsWeb) {
      _setStatus('agentEdit.webUnsupported');
      return;
    }

    final cancellation = LocalAgentRunCancellation();
    setState(() {
      _busy = true;
      _cancellation = cancellation;
      _statusKey = null;
      _output = '';
      _applied = false;
    });

    try {
      if (!await _canEditDocument()) {
        _finishBeforeApply('agentEdit.editPermissionDenied');
        return;
      }
      if (!widget.target.isFresh(widget.editorState)) {
        _finishBeforeApply('agentEdit.targetChanged');
        return;
      }
      final contextText = _contextForRequest();
      if (contextText.length > _maxContextCharacters) {
        _finishBeforeApply('agentEdit.contextTooLarge');
        return;
      }
      if (widget.documentBloc.isClosing ||
          widget.editorState.isDisposed ||
          !widget.editorState.editable) {
        _finishBeforeApply('agentEdit.editPermissionDenied');
        return;
      }

      const targetInstructions = 'Return only plain text for one paragraph. '
          'Do not include an explanation or Markdown fences.';
      final editAgent = LocalAgentDefinition(
        id: agent.id,
        name: agent.name,
        instructions: '${agent.instructions.trim()}\n\n$targetInstructions',
        model: agent.model,
      );
      final result = await _runtime.run(
        agent: editAgent,
        cancellation: cancellation,
        apiKey: _apiKey.text,
        task: request,
        includeDocument: contextText.isNotEmpty,
        documentText: contextText,
        contextLabel: widget.target.isInsertion
            ? 'Requested nearby paragraph context'
            : 'Selected text and requested paragraph context',
        mcpAuthorization: '',
        approveMcpCall: (_) async => false,
      );
      if (!mounted) return;
      setState(() {
        _busy = false;
        _cancellation = null;
        switch (result.status) {
          case LocalAgentRunStatus.completed:
            _output = result.text.trim();
            _statusKey = _output.isEmpty
                ? 'agentEdit.emptyResponse'
                : 'agentEdit.responseReady';
            break;
          case LocalAgentRunStatus.uncertain:
            _uncertain = true;
            _statusKey = 'agentEdit.requestUncertain';
            break;
          case LocalAgentRunStatus.cancelled:
            _statusKey = 'agentEdit.requestCancelled';
            break;
          case LocalAgentRunStatus.rejected:
          case LocalAgentRunStatus.permissionRejected:
          case LocalAgentRunStatus.approvalCancelled:
          case LocalAgentRunStatus.approvalLimit:
            _statusKey = 'agentEdit.requestRejected';
            break;
        }
      });
    } catch (_) {
      final uncertain = cancellation.mayHaveReachedProvider;
      if (!mounted) return;
      setState(() {
        _busy = false;
        _cancellation = null;
        _uncertain = uncertain;
        _statusKey = uncertain
            ? 'agentEdit.requestUncertain'
            : 'agentEdit.requestFailedBeforeSend';
      });
    }
  }

  Future<void> _applyChange() async {
    if (_busy || _output.trim().isEmpty || _uncertain || _applied) return;
    final output = _output.trim();
    if (RegExp(r'[\r\n]').hasMatch(output)) {
      _setStatus('agentEdit.replacementMustBeSingleParagraph');
      return;
    }

    setState(() {
      _busy = true;
      _statusKey = null;
    });
    try {
      if (!await _canEditDocument()) {
        _finishBeforeApply('agentEdit.editPermissionDenied');
        return;
      }
      if (!widget.target.isFresh(widget.editorState)) {
        _finishBeforeApply('agentEdit.targetChanged');
        return;
      }
      if (widget.documentBloc.isClosing ||
          widget.editorState.isDisposed ||
          !widget.editorState.editable) {
        _finishBeforeApply('agentEdit.editPermissionDenied');
        return;
      }

      final selection = widget.target.selection;
      final node = widget.editorState.getNodeAtPath(selection.start.path);
      if (node == null || node.delta == null) {
        _finishBeforeApply('agentEdit.targetChanged');
        return;
      }
      final transaction = widget.editorState.transaction;
      if (selection.isCollapsed) {
        transaction.insertText(node, selection.start.offset, output);
      } else {
        transaction.replaceText(
          node,
          selection.start.offset,
          selection.length,
          output,
        );
      }
      transaction.afterSelection = Selection.collapsed(
        Position(
          path: node.path,
          offset: selection.start.offset + output.length,
        ),
      );
      await widget.editorState.apply(transaction);
      if (!mounted) return;
      setState(() {
        _busy = false;
        _applied = true;
        _statusKey = 'agentEdit.applied';
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _statusKey = 'agentEdit.applyUncertain';
      });
    }
  }

  void _finishBeforeApply(String statusKey) {
    if (!mounted) return;
    setState(() {
      _busy = false;
      _cancellation = null;
      _statusKey = statusKey;
    });
  }

  void _setStatus(String statusKey) {
    if (!mounted) return;
    setState(() => _statusKey = statusKey);
  }

  void _cancelRun() {
    final cancellation = _cancellation;
    if (cancellation == null || cancellation.isCancelled) return;
    cancellation.cancel();
    _setStatus('agentEdit.cancellationRequested');
  }

  Future<void> _openAgentBuilder() async {
    final hostContext = widget.hostContext;
    final documentBloc = widget.documentBloc;
    final editorState = widget.editorState;
    final workspaceId = widget.workspaceId;
    Navigator.of(context).pop();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!hostContext.mounted) return;
      unawaited(
        LocalAgentRunnerDialog.show(
          hostContext,
          documentBloc: documentBloc,
          editorState: editorState,
          workspaceId: workspaceId,
        ),
      );
    });
  }

  Widget _previewCard(
    String title,
    String value, {
    bool insertionPoint = false,
  }) {
    final theme = AppFlowyTheme.of(context);
    final colorScheme = Theme.of(context).colorScheme;
    return Card(
      child: Padding(
        padding: EdgeInsets.all(theme.spacing.m),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(title.tr(), style: Theme.of(context).textTheme.titleSmall),
            SizedBox(height: theme.spacing.xs),
            Container(
              padding: EdgeInsets.all(theme.spacing.s),
              decoration: BoxDecoration(
                color: colorScheme.surfaceContainerHighest,
                borderRadius: BorderRadius.circular(theme.borderRadius.s),
              ),
              child: insertionPoint
                  ? Text('agentEdit.insertionPoint'.tr())
                  : SelectableText(value),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    final spacing = theme.spacing;
    final colors = Theme.of(context).colorScheme;
    final selectedAgent = _selectedAgent;

    return PopScope(
      canPop: !_busy,
      child: Dialog(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720, maxHeight: 780),
          child: Padding(
            padding: EdgeInsets.all(spacing.l),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'agentEdit.title'.tr(),
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                    ),
                    IconButton(
                      tooltip: 'agentEdit.close'.tr(),
                      onPressed: _busy ? null : () => Navigator.of(context).pop(),
                      icon: const Icon(Icons.close),
                    ),
                  ],
                ),
                Expanded(
                  child: ListView(
                    children: [
                      Text(
                        widget.target.isInsertion
                            ? 'agentEdit.insertionDescription'.tr()
                            : 'agentEdit.selectionDescription'.tr(),
                        style: Theme.of(context).textTheme.bodyMedium,
                      ),
                      SizedBox(height: spacing.m),
                      if (!_agentsLoaded)
                        const LinearProgressIndicator(minHeight: 2)
                      else if (_agentsFailed)
                        Text(
                          'agentEdit.agentLoadFailed'.tr(),
                          style: TextStyle(color: colors.error),
                        )
                      else if (_agents.isEmpty)
                        Card(
                          child: Padding(
                            padding: EdgeInsets.all(spacing.m),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('agentEdit.noAgent'.tr()),
                                SizedBox(height: spacing.s),
                                OutlinedButton.icon(
                                  onPressed: _openAgentBuilder,
                                  icon: const Icon(Icons.add),
                                  label: Text('agentEdit.createAgent'.tr()),
                                ),
                              ],
                            ),
                          ),
                        )
                      else
                        DropdownButtonFormField<String>(
                          value: selectedAgent?.id,
                          decoration: InputDecoration(
                            labelText: 'agentEdit.agent'.tr(),
                            border: const OutlineInputBorder(),
                            isDense: true,
                          ),
                          items: _agents
                              .map(
                                (agent) => DropdownMenuItem(
                                  value: agent.id,
                                  child: Text(agent.name),
                                ),
                              )
                              .toList(growable: false),
                          onChanged: _busy
                              ? null
                              : (id) => setState(() {
                                    _selectedAgentId = id;
                                    _output = '';
                                    _statusKey = null;
                                    _applied = false;
                                  }),
                        ),
                      SizedBox(height: spacing.s),
                      Text(
                        'agentEdit.mcpDisabledHint'.tr(),
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                              color: colors.onSurfaceVariant,
                            ),
                      ),
                    if (kIsWeb) ...[
                      SizedBox(height: spacing.s),
                      Text(
                        'agentEdit.webUnsupported'.tr(),
                        style: TextStyle(color: colors.error),
                      ),
                    ],
                      SizedBox(height: spacing.m),
                      TextField(
                        controller: _request,
                        enabled: !_busy,
                        minLines: 2,
                        maxLines: 4,
                        textAlign: TextAlign.start,
                        decoration: InputDecoration(
                          labelText: 'agentEdit.request'.tr(),
                          border: const OutlineInputBorder(),
                          isDense: true,
                        ),
                        onChanged: (_) => setState(() {
                          _output = '';
                          _statusKey = null;
                          _applied = false;
                        }),
                      ),
                      CheckboxListTile(
                        contentPadding: EdgeInsets.zero,
                        value: _includeParagraphContext,
                        controlAffinity: ListTileControlAffinity.leading,
                        title: Text('agentEdit.includeContext'.tr()),
                        subtitle: Text(
                          widget.target.isInsertion
                              ? 'agentEdit.insertionContextHint'.tr()
                              : 'agentEdit.selectionContextHint'.tr(),
                        ),
                        onChanged: _busy
                            ? null
                            : (value) => setState(() {
                                  _includeParagraphContext = value ?? false;
                                  _output = '';
                                  _statusKey = null;
                                  _applied = false;
                                }),
                      ),
                      if (!kIsWeb) ...[
                        TextField(
                          controller: _apiKey,
                          enabled: !_busy,
                          obscureText: true,
                          decoration: InputDecoration(
                            labelText: 'agentEdit.apiKey'.tr(),
                            border: const OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                        SizedBox(height: spacing.s),
                        Text(
                          'agentEdit.secretHandling'.tr(),
                          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                                color: colors.onSurfaceVariant,
                              ),
                        ),
                      ],
                      CheckboxListTile(
                        contentPadding: EdgeInsets.zero,
                        value: _confirmDisclosure,
                        controlAffinity: ListTileControlAffinity.leading,
                        title: Text(
                          widget.target.isInsertion
                              ? 'agentEdit.disclosureInsertion'.tr()
                              : 'agentEdit.disclosureSelection'.tr(),
                        ),
                        subtitle: Text('agentEdit.disclosureDetails'.tr()),
                        onChanged: _busy
                            ? null
                            : (value) => setState(
                                  () => _confirmDisclosure = value ?? false,
                                ),
                      ),
                      _previewCard(
                        'agentEdit.before',
                        widget.target.beforeText,
                        insertionPoint: widget.target.isInsertion,
                      ),
                      if (_output.isNotEmpty)
                        _previewCard('agentEdit.after', _output),
                      if (_statusKey != null) ...[
                        SizedBox(height: spacing.s),
                        Text(
                          _statusKey!.tr(),
                          style: TextStyle(
                            color: _uncertain ||
                                    _statusKey == 'agentEdit.targetChanged' ||
                                    _statusKey == 'agentEdit.applyUncertain'
                                ? colors.error
                                : colors.onSurfaceVariant,
                          ),
                        ),
                      ],
                      if (_uncertain) ...[
                        SizedBox(height: spacing.s),
                        OutlinedButton(
                          onPressed: _busy
                              ? null
                              : () => setState(() {
                                    _uncertain = false;
                                    _statusKey = 'agentEdit.uncertainAcknowledged';
                                  }),
                          child: Text('agentEdit.inspectBeforeRetry'.tr()),
                        ),
                      ],
                    ],
                  ),
                ),
                SizedBox(height: spacing.m),
                Wrap(
                  alignment: WrapAlignment.end,
                  spacing: spacing.s,
                  runSpacing: spacing.s,
                  children: [
                    if (_cancellation != null && !_cancellation!.isCancelled)
                      OutlinedButton.icon(
                        onPressed: _cancelRun,
                        icon: const Icon(Icons.stop_circle_outlined),
                        label: Text('agentEdit.cancelRun'.tr()),
                      ),
                    OutlinedButton(
                      onPressed: _busy
                          ? null
                          : () => Navigator.of(context).pop(),
                      child: Text('agentEdit.close'.tr()),
                    ),
                    if (_output.isNotEmpty)
                      FilledButton.tonalIcon(
                        onPressed: _busy || _uncertain || _applied
                            ? null
                            : _applyChange,
                        icon: const Icon(Icons.check),
                        label: Text('agentEdit.apply'.tr()),
                      ),
                    FilledButton.icon(
                      onPressed: _busy ||
                              _uncertain ||
                              _agents.isEmpty ||
                              !_agentsLoaded ||
                              _agentsFailed ||
                              !_confirmDisclosure ||
                              kIsWeb
                          ? null
                          : _runEdit,
                      icon: _busy
                          ? const SizedBox.square(
                              dimension: 16,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.auto_awesome_outlined),
                      label: Text(
                        _busy
                            ? 'agentEdit.running'.tr()
                            : 'agentEdit.generate'.tr(),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
