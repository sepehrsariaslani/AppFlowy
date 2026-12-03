import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart' show WorkspaceTypePB;
import 'package:appflowy_result/appflowy_result.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_pipeline.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class LocalAgentPipelineDialog extends StatefulWidget {
  const LocalAgentPipelineDialog({
    super.key, required this.agents, required this.workspaceId, required this.accountId, required this.stillValid,
  });
  final List<LocalAgentDefinition> agents;
  final String workspaceId;
  final String accountId;
  final bool Function() stillValid;

  @override
  State<LocalAgentPipelineDialog> createState() => _PipelineState();
}

class _PipelineState extends State<LocalAgentPipelineDialog> {
  final _task = TextEditingController();
  final _key = TextEditingController();
  final _stages = <LocalAgentDefinition>[];
  final _outputs = <String>[];
  LocalAgentRunCancellation? _active;
  bool _consent = false;
  bool _handoff = false;
  bool _stopped = false;
  bool _started = false;
  bool _busy = false;
  String? _status;

  bool get _valid => mounted && widget.stillValid();
  bool get _complete => _started && _outputs.length == _stages.length;
  bool get _canHandoff => _outputs.isNotEmpty &&
      _outputs.last.length <= maxLocalAgentPipelineHandoffCharacters;

  @override
  void dispose() {
    _active?.cancel();
    _key.clear();
    _key.dispose();
    _task.dispose();
    _outputs.clear();
    super.dispose();
  }

  void _changed() => setState(() => _consent = false);

  Future<void> _run() async {
    if (!_valid || _busy || _stopped || _complete || !_consent ||
        !validLocalAgentPipeline(_stages) || _task.text.trim().isEmpty ||
        _key.text.trim().isEmpty || (_handoff && !_canHandoff)) return;
    final stages = List<LocalAgentDefinition>.unmodifiable(_stages);
    final index = _outputs.length;
    final task = _task.text;
    final apiKey = _key.text;
    final handoff = _handoff ? _outputs.last : null;
    final cancellation = LocalAgentRunCancellation();
    setState(() {
      _started = true;
      _busy = true;
      _consent = false;
      _handoff = false;
      _active = cancellation;
      _status = null;
    });
    try {
      final result = await const LocalAgentPipeline().runStep(
        stages: stages, index: index, task: task, apiKey: apiKey,
        approvedPreviousOutput: handoff, cancellation: cancellation,
        stillAuthorized: () async {
          if (!_valid || cancellation.isCancelled) return false;
          final current = await const LocalAgentDefinitionStore().load(widget.workspaceId);
          final user = (await UserBackendService.getCurrentUserProfile()).toNullable();
          final workspace = (await UserBackendService.getCurrentWorkspace()).toNullable();
          return _valid && !cancellation.isCancelled &&
              user?.id.toString() == widget.accountId &&
              user?.workspaceType == WorkspaceTypePB.LocalW &&
              workspace?.id == widget.workspaceId &&
              pipelineDefinitionsCurrent(stages, current);
        },
      );
      if (!_valid) return;
      setState(() {
        if (result.status == LocalAgentRunStatus.completed && !cancellation.isCancelled) {
          if (result.text.length > maxLocalAgentPipelineHandoffCharacters) {
            _stopped = true;
            _status = 'agentPipeline.tooLarge';
          } else {
            _outputs.add(result.text);
            _status = _complete ? 'agentPipeline.complete' : 'agentPipeline.review';
          }
        } else {
          _stopped = true;
          _status = result.status == LocalAgentRunStatus.uncertain ||
                  result.inspectBeforeNextRun || cancellation.mayHaveReachedProvider
              ? 'agentPipeline.uncertain' : 'agentPipeline.stopped';
        }
      });
    } catch (_) {
      if (_valid) setState(() { _stopped = true; _status = 'agentPipeline.uncertain'; });
    } finally {
      if (mounted) setState(() {
        _active = null;
        _busy = false;
        if (_stopped || _complete || !_valid) _key.clear();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    context.watch<UserWorkspaceBloc?>();
    final valid = _valid;
    final eligible = widget.agents.where(isPipelineAgent).toList();
    final index = _outputs.length;
    final canRun = valid && !_busy && !_stopped && !_complete &&
        _consent && validLocalAgentPipeline(_stages);
    return AlertDialog(
      title: Text('agentPipeline.title'.tr()),
      content: SizedBox(width: 600, child: SingleChildScrollView(child: !valid
        ? Text('agentPipeline.changed'.tr())
        : Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('agentPipeline.hint'.tr()),
          if (!_started) ...[
            if (eligible.length < 2) Text('agentPipeline.needAgents'.tr()),
            for (final agent in eligible)
              CheckboxListTile(
                value: _stages.any((item) => item.id == agent.id),
                title: Text(agent.name), subtitle: Text(agent.model),
                onChanged: (value) => setState(() {
                  if (value == true) {
                    if (_stages.length < maxLocalAgentPipelineSteps) _stages.add(agent);
                  } else {
                    _stages.removeWhere((item) => item.id == agent.id);
                  }
                  _consent = false;
                }),
              ),
            Text('agentPipeline.order'.tr(), style: Theme.of(context).textTheme.titleSmall),
            for (var i = 0; i < _stages.length; i++)
              Row(children: [
                Expanded(child: Text('${i + 1}. ${_stages[i].name}')),
                IconButton(tooltip: 'agentPipeline.up'.tr(), icon: const Icon(Icons.arrow_upward),
                  onPressed: i == 0 ? null : () => setState(() {
                    final item = _stages.removeAt(i);
                    _stages.insert(i - 1, item);
                    _consent = false;
                  })),
                IconButton(tooltip: 'agentPipeline.down'.tr(), icon: const Icon(Icons.arrow_downward),
                  onPressed: i + 1 == _stages.length ? null : () => setState(() {
                    final item = _stages.removeAt(i);
                    _stages.insert(i + 1, item);
                    _consent = false;
                  })),
              ]),
          ],
          TextField(controller: _task, enabled: !_busy && !_stopped && !_complete && !_started,
            maxLength: 8000, minLines: 2, maxLines: 4, onChanged: (_) => _changed(),
            decoration: InputDecoration(labelText: 'agentRunner.task'.tr())),
          if (!_complete && !_stopped)
            TextField(controller: _key, enabled: !_busy, obscureText: true,
              autocorrect: false, enableSuggestions: false, onChanged: (_) => _changed(),
              decoration: InputDecoration(labelText: 'agentRunner.apiKey'.tr())),
          for (var i = 0; i < _outputs.length; i++) ...[
            const Divider(),
            Text('${i + 1}. ${_stages[i].name}', style: Theme.of(context).textTheme.titleSmall),
            SelectableText(_outputs[i]),
            Align(alignment: AlignmentDirectional.centerStart,
              child: TextButton(onPressed: () async {
                if (_valid) await Clipboard.setData(ClipboardData(text: _outputs[i]));
              }, child: Text('agentPipeline.copy'.tr()))),
          ],
          if (index < _stages.length && !_stopped && !_complete) ...[
            const Divider(),
            Text('agentPipeline.next'.tr(), style: Theme.of(context).textTheme.titleSmall),
            Text('${_stages[index].name} · ${_stages[index].model}'),
            SelectableText(_stages[index].instructions),
            if (index > 0) CheckboxListTile(
              value: _handoff, onChanged: _busy || !_canHandoff ? null : (value) =>
                setState(() { _handoff = value ?? false; _consent = false; }),
              title: Text('agentPipeline.handoff'.tr()),
            ),
            CheckboxListTile(value: _consent,
              onChanged: _busy ? null : (value) => setState(() => _consent = value ?? false),
              title: Text('agentPipeline.consent'.tr())),
          ],
          if (_busy) const LinearProgressIndicator(),
          if (_status != null) Text(_status!.tr()),
        ]))),
      actions: [
        TextButton(onPressed: _busy ? () => _active?.cancel() : () => Navigator.pop(context),
          child: Text((_busy ? 'agentRunner.cancelRun' : 'agentRunner.close').tr())),
        if (!_complete && !_stopped)
          FilledButton(onPressed: canRun ? _run : null, child: Text('agentPipeline.runStep'.tr())),
      ],
    );
  }
}
