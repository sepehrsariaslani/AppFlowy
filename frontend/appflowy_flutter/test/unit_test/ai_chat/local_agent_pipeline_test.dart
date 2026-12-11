import 'package:appflowy/plugins/ai_chat/application/local_agent_pipeline.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const a = LocalAgentDefinition(id:'a',name:'A',instructions:'x',model:'test');
  const b = LocalAgentDefinition(id:'b',name:'B',instructions:'y',model:'test');
  const c = LocalAgentDefinition(id:'c',name:'C',instructions:'z',model:'test',mcpServerUrl:'https://example.com');
  test('pipeline requires distinct agents without tools', () {
    expect(validLocalAgentPipeline([a,b]),isTrue);
    expect(validLocalAgentPipeline([a,a]),isFalse);
    expect(validLocalAgentPipeline([a,c]),isFalse);
    expect(validLocalAgentPipeline([a]),isFalse);
  });
  test('definitions must match the saved snapshot', () {
    expect(pipelineDefinitionsCurrent([a,b],[b,a]),isTrue);
    expect(pipelineDefinitionsCurrent([a,b],[a]),isFalse);
    expect(pipelineDefinitionsCurrent([a,b],[a,b,b]),isFalse);
  });
  test('stale scope and invalid handoff are rejected before HTTP', () async {
    for (final (index, previous, allowed) in [(0,'previous',true),(1,null,false)]) {
      final cancel = LocalAgentRunCancellation();
      final result = await const LocalAgentPipeline().runStep(stages:[a,b],
        index:index,task:'task',apiKey:'not-real',approvedPreviousOutput:previous,
        cancellation:cancel,stillAuthorized:() async=>allowed,);
      expect(result.status,LocalAgentRunStatus.rejected);
      expect(cancel.mayHaveReachedProvider,isFalse);
    }
  });
}
