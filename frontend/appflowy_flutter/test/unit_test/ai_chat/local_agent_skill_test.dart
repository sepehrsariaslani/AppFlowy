import 'package:appflowy/plugins/ai_chat/application/local_agent_skill_service.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('skill snapshot exact matching', () {
    const original = LocalAgentSkillSnapshot(id:'a',name:'مهارت',instructions:'خلاصه کن');
    expect(original.matches(original),isTrue);
    expect(original.matches(const LocalAgentSkillSnapshot(id:'a',name:'مهارت',instructions:'ویرایش کن')),isFalse);
    expect(original.matches(const LocalAgentSkillSnapshot(id:'b',name:'مهارت',instructions:'خلاصه کن')),isFalse);
  });
  test('skill text bounds', () {
    expect(isValidLocalAgentSkill(''),isFalse);
    expect(isValidLocalAgentSkill(List.filled(8000,'😀').join()),isTrue);
    expect(isValidLocalAgentSkill(List.filled(8001,'الف').join()),isFalse);
  });
  test('skill cannot be combined with memory or MCP before HTTP', () async {
    for (final (memory, url) in [('memory',''),(null,'https://service.example.com/mcp')]) {
      final cancel = LocalAgentRunCancellation();
      final result = await const LocalAgentRuntime().run(
        agent: LocalAgentDefinition(id:'a',name:'a',instructions:'x',model:'test',
          mcpServerLabel:'one',mcpServerUrl:url,mcpAllowedTools:['read'],),
        cancellation:cancel,apiKey:'not-real',task:'test',includeDocument:false,
        documentText:'',mcpAuthorization:'',approvedMemory:memory,
        approvedSkillInstructions:'skill',approveMcpCall:(_) async=>false,
      );
      expect(result.status,LocalAgentRunStatus.rejected);
      expect(cancel.mayHaveReachedProvider,isFalse);
    }
  });
}
