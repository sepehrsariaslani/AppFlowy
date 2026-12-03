import 'dart:async';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_edit_target.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:appflowy/plugins/ai_chat/presentation/local_agent_runner_dialog.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/user/application/user_service.dart';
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
    final capture = LocalAgentEditTarget.capture(editorState);
    final target = capture.target;
    if (target == null) {
      final messageKey = switch (capture.failure) {
        LocalAgentEditCaptureFailure.noSelection => 'agentEdit.unsupportedTarget',
        LocalAgentEditCaptureFailure.unsupportedStructure =>
          'agentEdit.unsupportedStructure',
        LocalAgentEditCaptureFailure.selectionTooLarge =>
          'agentEdit.selectionTooLarge',
        null => 'agentEdit.unsupportedTarget',
      };
      showToastNotification(message: messageKey.tr());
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
  bool _includeBlockContext = false;
  bool _confirmDisclosure = false;
  bool _busy = false;
  bool _uncertain = false;
  bool _applied = false;
  String? _statusKey;
  String _output = '';
  List<List<String>> _outputBlocks = const [];
  LocalAgentRunCancellation? _cancellation;
  late final String? _accountId;

  LocalAgentDefinition? get _selectedAgent =>
      _agents.where((agent) => agent.id == _selectedAgentId).firstOrNull;

  @override
  void initState() {
    super.initState();
    _accountId = context.read<UserWorkspaceBloc?>()?.state.userProfile.id.toString();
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
    if (!mounted || !widget.hostContext.mounted ||
        widget.documentBloc.isClosing ||
        widget.editorState.isDisposed ||
        !widget.editorState.editable) {
      return false;
    }
    final activeWorkspace = context
        .read<UserWorkspaceBloc?>()
        ?.state
        .currentWorkspace
        ?.workspaceId;
    if (activeWorkspace != widget.workspaceId || _accountId == null ||
        _accountId == '0') return false;

    try {
      final user = (await UserBackendService.getCurrentUserProfile()).toNullable();
      final workspace = (await UserBackendService.getCurrentWorkspace()).toNullable();
      if (user?.id.toString() != _accountId || workspace?.id != widget.workspaceId) {
        return false;
      }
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
      if (!mounted || !widget.hostContext.mounted ||
          widget.documentBloc.isClosing ||
          widget.editorState.isDisposed ||
          !widget.editorState.editable ||
          context.read<UserWorkspaceBloc?>()?.state.userProfile.id.toString() != _accountId ||
          context.read<UserWorkspaceBloc?>()?.state.currentWorkspace?.workspaceId !=
              widget.workspaceId) {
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
        includeBlockContext: _includeBlockContext,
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
    final apiKey = _apiKey.text;
    setState(() {
      _confirmDisclosure = false;
      _busy = true;
      _cancellation = cancellation;
      _statusKey = null;
      _output = '';
      _outputBlocks = const [];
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

      final targetInstructions = widget.target.requiresStructuredOutput
          ? 'The user-selected content is JSON with blocks and formatted text '
              'runs. Return only compact JSON with the same blocks and the '
              'same number and order of runs in each block, using this shape: '
              '{"blocks":[{"runs":["replacement text"]}]}. Rewrite only '
              'run text. Each run must stay one paragraph; do not insert line '
              'breaks, change block/run counts, or include explanations or '
              'Markdown fences. Formatting, links, and block order are kept '
              'locally by the editor.'
          : 'Return only plain text for one paragraph. Do not include an '
              'explanation or Markdown fences.';
      final editAgent = LocalAgentDefinition(
        id: agent.id,
        name: agent.name,
        instructions: '${agent.instructions.trim()}\n\n$targetInstructions',
        model: agent.model,
      );
      final result = await _runtime.run(
        agent: editAgent,
        requestStillAuthorized: () async => await _canEditDocument() &&
            !cancellation.isCancelled && widget.target.isFresh(widget.editorState),
        cancellation: cancellation,
        apiKey: apiKey,
        task: request,
        includeDocument: contextText.isNotEmpty,
        documentText: contextText,
        contextLabel: widget.target.isInsertion
            ? 'Requested paragraph context'
            : 'Selected blocks and formatting structure',
        mcpAuthorization: '',
        approveMcpCall: (_) async => false,
      );
      List<List<String>>? generatedBlocks;
      String? responseFailureKey;
      if (result.status == LocalAgentRunStatus.completed) {
        try {
          generatedBlocks = widget.target.parseGeneratedResponse(result.text);
        } on LocalAgentEditResponseException catch (error) {
          responseFailureKey = switch (error.failure) {
            LocalAgentEditResponseFailure.multipleParagraphs =>
              'agentEdit.replacementMustBeSingleParagraph',
            LocalAgentEditResponseFailure.unsupportedStructure =>
              'agentEdit.responseFormatUnsupported',
          };
        }
      }
      if (!mounted) return;
      setState(() {
        _busy = false;
        _cancellation = null;
        switch (result.status) {
          case LocalAgentRunStatus.completed:
            if (responseFailureKey != null || generatedBlocks == null) {
              _output = '';
              _outputBlocks = const [];
              _statusKey = responseFailureKey ??
                  'agentEdit.responseFormatUnsupported';
            } else {
              _outputBlocks = generatedBlocks;
              _output = widget.target.previewText(generatedBlocks);
              _statusKey = _output.trim().isEmpty
                  ? 'agentEdit.emptyResponse'
                  : 'agentEdit.responseReady';
            }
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

      final transaction = widget.target.buildApplyTransaction(
        widget.editorState,
        _outputBlocks,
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
        // The transaction may have reached the editor before the error.
        // Never allow this preview to be applied again.
        _uncertain = true;
        _output = '';
        _outputBlocks = const [];
        _confirmDisclosure = false;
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
    List<List<LocalAgentEditRun>>? richBlocks,
  }) {
    final theme = AppFlowyTheme.of(context);
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final bodyStyle = textTheme.bodyMedium ?? const TextStyle();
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
                  : richBlocks == null
                      ? SelectableText(value)
                      : SelectableText.rich(
                          TextSpan(
                            style: bodyStyle,
                            children: [
                              for (var blockIndex = 0;
                                  blockIndex < richBlocks.length;
                                  blockIndex++) ...[
                                if (blockIndex > 0)
                                  const TextSpan(text: '\n'),
                                for (final run in richBlocks[blockIndex])
                                  TextSpan(
                                    text: run.text,
                                    style: _previewStyle(
                                      run,
                                      bodyStyle,
                                      colorScheme,
                                    ),
                                  ),
                              ],
                            ],
                          ),
                        ),
            ),
          ],
        ),
      ),
    );
  }

  TextStyle _previewStyle(
    LocalAgentEditRun run,
    TextStyle baseStyle,
    ColorScheme colorScheme,
  ) {
    final attributes = run.attributes;
    final isLink = (attributes[AppFlowyRichTextKeys.href] is String &&
            (attributes[AppFlowyRichTextKeys.href] as String).isNotEmpty) ||
        attributes['is_page_link'] == true;
    final decorations = <TextDecoration>[
      if (attributes[AppFlowyRichTextKeys.underline] == true || isLink)
        TextDecoration.underline,
      if (attributes[AppFlowyRichTextKeys.strikethrough] == true)
        TextDecoration.lineThrough,
    ];
    final isCode = attributes[AppFlowyRichTextKeys.code] == true;
    final textColor = attributes[AppFlowyRichTextKeys.textColor];
    final backgroundColor = attributes[AppFlowyRichTextKeys.backgroundColor] ??
        attributes[AppFlowyRichTextKeys.findBackgroundColor];
    final fontFamily = attributes[AppFlowyRichTextKeys.fontFamily];
    final fontSize = attributes[AppFlowyRichTextKeys.fontSize];
    return baseStyle.copyWith(
      fontWeight: attributes[AppFlowyRichTextKeys.bold] == true
          ? FontWeight.bold
          : null,
      fontStyle: attributes[AppFlowyRichTextKeys.italic] == true
          ? FontStyle.italic
          : null,
      decoration: decorations.isEmpty
          ? null
          : TextDecoration.combine(decorations),
      color: attributes[AppFlowyRichTextKeys.transparent] == true
          ? Colors.transparent
          : textColor is String
              ? textColor.tryToColor()
              : isLink
                  ? colorScheme.primary
                  : null,
      fontFamily: fontFamily is String
          ? fontFamily
          : isCode
              ? 'monospace'
              : null,
      fontSize: fontSize is num ? fontSize.toDouble() : null,
      backgroundColor: backgroundColor is String
          ? backgroundColor.tryToColor()
          : isCode
              ? colorScheme.surfaceContainerHighest
              : null,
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
                                    _confirmDisclosure = false;
                                    _output = '';
                                    _outputBlocks = const [];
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
                          _outputBlocks = const [];
                          _statusKey = null;
                          _applied = false;
                          _confirmDisclosure = false;
                        }),
                      ),
                      CheckboxListTile(
                        contentPadding: EdgeInsets.zero,
                        value: _includeBlockContext,
                        controlAffinity: ListTileControlAffinity.leading,
                        title: Text(
                          (widget.target.isInsertion
                                  ? 'agentEdit.includeContext'
                                  : 'agentEdit.includeSelectedBlocksContext')
                              .tr(),
                        ),
                        subtitle: Text(
                          widget.target.isInsertion
                              ? 'agentEdit.insertionContextHint'.tr()
                              : 'agentEdit.selectedBlocksContextHint'.tr(),
                        ),
                        onChanged: _busy
                            ? null
                            : (value) => setState(() {
                                  _includeBlockContext = value ?? false;
                                  _confirmDisclosure = false;
                                  _output = '';
                                  _outputBlocks = const [];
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
                        richBlocks: widget.target.isInsertion
                            ? null
                            : widget.target.beforeRuns,
                      ),
                      if (_output.isNotEmpty)
                        _previewCard(
                          'agentEdit.after',
                          _output,
                          richBlocks: widget.target.isInsertion
                              ? null
                              : widget.target.previewRuns(_outputBlocks),
                        ),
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
