import 'package:appflowy/plugins/ai_chat/application/local_agent_memory_store.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const store = LocalAgentMemoryStore();
  const scope = LocalAgentMemoryScope(accountId: 'u1', workspaceId: 'w1', agentId: 'a1');
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<bool> write(String before, String after, {bool allowed = true}) =>
      store.replace(scope: scope, expected: before, note: after,
        stillValid: () => allowed,);

  test('scope includes account, workspace and agent without key collisions', () async {
    expect(await write('', 'فارسی'), isTrue);
    expect(await store.load(scope), 'فارسی');
    for (final other in [
      const LocalAgentMemoryScope(accountId: 'u2', workspaceId: 'w1', agentId: 'a1'),
      const LocalAgentMemoryScope(accountId: 'u1', workspaceId: 'w2', agentId: 'a1'),
      const LocalAgentMemoryScope(accountId: 'u1', workspaceId: 'w1', agentId: 'a2'),
    ]) {
      expect(await store.load(other), isEmpty);
    }
    expect(await write('فارسی', ''), isTrue);
    expect(await store.load(scope), isEmpty);
  });

  test('stale or invalidated write is rejected', () async {
    expect(await write('', 'first'), isTrue);
    expect(await write('', 'stale'), isFalse);
    expect(await write('first', 'denied', allowed: false), isFalse);
    expect(await store.load(scope), 'first');
  });

  test('concurrent writes with the same snapshot do not overwrite each other', () async {
    final results = await Future.wait([write('', 'a'), write('', 'b')]);
    expect(results.where((ok) => ok).length, 1);
    expect(await store.load(scope), anyOf('a', 'b'));
  });

  test('invalid memory or memory with MCP is rejected before any request', () async {
    const runtime = LocalAgentRuntime();
    for (final (note, mcp) in [
      ('', false),
      (List.filled(4001, 'a').join(), false),
      ('approved note', true),
    ]) {
      final cancellation = LocalAgentRunCancellation();
      final result = await runtime.run(
        agent: LocalAgentDefinition(
          id: 'a', name: 'agent', instructions: 'test', model: 'test',
          mcpServerLabel: mcp ? 'test' : '',
          mcpServerUrl: mcp ? 'https://example.com' : '',
          mcpAllowedTools: mcp ? ['read'] : [],
        ),
        cancellation: cancellation,
        apiKey: 'not-a-real-key',
        task: 'test',
        includeDocument: false,
        documentText: '',
        approvedMemory: note,
        mcpAuthorization: '',
        approveMcpCall: (_) async => false,
      );
      expect(result.status, LocalAgentRunStatus.rejected);
      expect(cancellation.mayHaveReachedProvider, isFalse);
    }
  });

  test('bounded Unicode notes and invalid NUL', () {
    expect(isValidLocalAgentMemory(List.filled(4000, '😀').join()), isTrue);
    expect(isValidLocalAgentMemory(List.filled(4001, 'الف').join()), isFalse);
    expect(isValidLocalAgentMemory(String.fromCharCode(0)), isFalse);
  });
}
