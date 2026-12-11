import 'package:appflowy/plugins/ai_chat/application/local_agent_connections.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

LocalAgentConnection profile(String id, {bool enabled = true, List<String> tools = const ['read']}) =>
    LocalAgentConnection(id: id, name: id, label: id, url: 'https://$id.example.com/mcp',
      allowedTools: tools, enabled: enabled,);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const store = LocalAgentConnectionStore();
  const scope = LocalAgentConnectionScope('account', 'workspace');
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('catalog scope and snapshot conflicts', () async {
    final entries = [profile('one'), profile('two')];
    expect(await store.replace(scope: scope, expected: [], entries: entries,
      stillValid: () => true,), isTrue,);
    expect(await store.load(const LocalAgentConnectionScope('other', 'workspace')), isEmpty);
    expect(await store.load(const LocalAgentConnectionScope('account', 'other')), isEmpty);
    expect(await store.replace(scope: scope, expected: [], entries: [],
      stillValid: () => true,), isFalse,);
    expect(await store.replace(scope: scope, expected: entries, entries: [],
      stillValid: () => false,), isFalse,);
    expect(await store.replace(scope: scope, expected: entries, entries: [],
      stillValid: () => true,), isTrue,);
    expect(await store.load(scope), isEmpty);
  });

  test('disabling or editing an approved profile invalidates grant', () {
    final one = profile('one');
    expect(currentLocalAgentConnections([one], [one]), isTrue);
    expect(currentLocalAgentConnections([one], [profile('one', enabled: false)]), isFalse);
    expect(currentLocalAgentConnections([one], [profile('one', tools: ['write'])]), isFalse);
    expect(currentLocalAgentConnections([one], []), isFalse);
  });

  test('secrets not serialized and allowlist is scoped by server', () {
    final one = profile('one');
    final grant = one.grant('temporary-token');
    expect(catalogSnapshot([one]), isNot(contains('temporary-token')));
    expect(grant.toTool()['require_approval'], 'always');
    expect(grant.permits(const LocalAgentMcpApproval(requestId: 'x',
      serverLabel: 'two', toolName: 'read', arguments: {},),), isFalse,);
    expect(grant.permits(const LocalAgentMcpApproval(requestId: 'x',
      serverLabel: 'one', toolName: 'write', arguments: {},),), isFalse,);
    expect(validLocalAgentMcpGrants([grant, grant]), isFalse);
    expect(validLocalAgentMcpGrants([grant, profile('two').grant()]), isTrue);
  });

  test('observed call must match approved server, tool and arguments', () {
    final grant = profile('one').grant();
    final approved = {'x': const LocalAgentMcpApproval(requestId: 'x',
      serverLabel: 'one', toolName: 'read', arguments: {'a': 1, 'b': [2]},),};
    Map<String, dynamic> call({String id = 'x', String label = 'one',
      String tool = 'read', String args = '{"b":[2],"a":1}',}) =>
      {'type': 'mcp_call', 'approval_request_id': id, 'server_label': label,
        'name': tool, 'arguments': args,};
    bool matches(Map<String, dynamic> item) =>
      localAgentObservedCallsMatch({'output': [item]}, approved, [grant]);
    expect(matches(call()), isTrue);
    expect(matches(call(id: 'missing')), isFalse);
    expect(matches(call(label: 'two')), isFalse);
    expect(matches(call(tool: 'write')), isFalse);
    expect(matches(call(args: '{"a":2,"b":[2]}')), isFalse);
    expect(localAgentObservedCallsMatch({'output': [call()]}, {}, [grant]), isFalse);
  });

  test('catalog grant without active scope is rejected before HTTP', () async {
    final cancellation = LocalAgentRunCancellation();
    final result = await const LocalAgentRuntime().run(
      agent: const LocalAgentDefinition(id: 'a', name: 'a', instructions: 'x', model: 'test'),
      cancellation: cancellation, apiKey: 'not-a-real-key', task: 'test',
      includeDocument: false, documentText: '', mcpAuthorization: '',
      approvedConnections: [profile('one').grant()],
      connectionsStillAuthorized: () async => false,
      approveMcpCall: (_) async => false,
    );
    expect(result.status, LocalAgentRunStatus.permissionRejected);
    expect(cancellation.mayHaveReachedProvider, isFalse);
  });
}
