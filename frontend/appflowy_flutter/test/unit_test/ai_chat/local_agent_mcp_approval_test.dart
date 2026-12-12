import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  Map<String, dynamic> approval({
    String id = 'approval_1',
    Object? args = '{"id":1}',
  }) =>
      {
        'type': 'mcp_approval_request',
        'id': id,
        'server_label': 'test_server',
        'name': 'read_item',
        'arguments': args,
      };

  test('valid approval preserves decoded arguments', () {
    final result = parseLocalAgentMcpApprovals({'output': [approval()]});
    expect(result.single.requestId, 'approval_1');
    expect(result.single.arguments, {'id': 1});
  });

  test('duplicate or blank approval IDs fail closed', () {
    for (final output in [[approval(), approval()], [approval(id: '')]]) {
      expect(() => parseLocalAgentMcpApprovals({'output': output}),
          throwsFormatException,);
    }
  });

  test('malformed or non-object arguments fail closed', () {
    for (final args in ['[1]', 'not JSON', null, 1]) {
      expect(() => parseLocalAgentMcpApprovals({'output': [approval(args: args)]}),
          throwsFormatException,);
    }
  });

  test('missing output is rejected; ordinary text has no approvals', () {
    expect(() => parseLocalAgentMcpApprovals({}), throwsFormatException);
    expect(parseLocalAgentMcpApprovals({'output': [{'type': 'message'}]}), isEmpty);
  });
}
