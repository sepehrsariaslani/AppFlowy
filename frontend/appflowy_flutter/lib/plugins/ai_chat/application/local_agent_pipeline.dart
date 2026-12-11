import 'dart:convert';

import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';

const maxLocalAgentPipelineSteps = 4;
const maxLocalAgentPipelineHandoffCharacters = 30000;

bool isPipelineAgent(LocalAgentDefinition agent) =>
    agent.id.isNotEmpty && agent.name.trim().isNotEmpty &&
    agent.instructions.trim().isNotEmpty && agent.model.trim().isNotEmpty &&
    agent.mcpServerUrl.trim().isEmpty;

bool validLocalAgentPipeline(List<LocalAgentDefinition> stages) =>
    stages.length >= 2 && stages.length <= maxLocalAgentPipelineSteps &&
    stages.every(isPipelineAgent) &&
    stages.map((agent) => agent.id).toSet().length == stages.length;

bool pipelineDefinitionsCurrent(List<LocalAgentDefinition> selected,
    List<LocalAgentDefinition> current,) =>
    validLocalAgentPipeline(selected) && selected.every((stage) =>
      current.where((agent) => agent.id == stage.id).length == 1 &&
      current.any((agent) => jsonEncode(stage.toJson()) == jsonEncode(agent.toJson())),);

/// Each call is exactly one user-approved step. No background scheduler,
/// automatic retry, implicit handoff, external tools or document reads.
class LocalAgentPipeline {
  const LocalAgentPipeline();
  Future<LocalAgentRunResult> runStep({
    required List<LocalAgentDefinition> stages,
    required int index,
    required String task,
    required String apiKey,
    required String? approvedPreviousOutput,
    required LocalAgentRunCancellation cancellation,
    required Future<bool> Function() stillAuthorized,
  }) async {
    LocalAgentRunResult reject() => LocalAgentRunResult(
      operationId: cancellation.operationId, status: LocalAgentRunStatus.rejected,);
    if (!validLocalAgentPipeline(stages) || index < 0 || index >= stages.length ||
        task.trim().isEmpty || task.length > 8000 || apiKey.trim().isEmpty ||
        (approvedPreviousOutput != null && (index == 0 ||
          approvedPreviousOutput.trim().isEmpty ||
          approvedPreviousOutput.length > maxLocalAgentPipelineHandoffCharacters))) {
      return reject();
    }
    try {
      if (!await stillAuthorized() || cancellation.isCancelled) return reject();
    } catch (_) {
      return reject();
    }
    return const LocalAgentRuntime().run(
      agent: stages[index],
      requestStillAuthorized: stillAuthorized,
      cancellation: cancellation,
      apiKey: apiKey, task: task,
      includeDocument: approvedPreviousOutput != null,
      documentText: approvedPreviousOutput ?? '',
      contextLabel: 'User-approved previous agent response',
      mcpAuthorization: '',
      approveMcpCall: (_) async => false,
    );
  }
}
