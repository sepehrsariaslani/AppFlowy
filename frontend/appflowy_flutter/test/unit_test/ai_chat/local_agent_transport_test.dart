import 'dart:convert';

import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  Future<LocalAgentRunResult> run(http.Client client) =>
      LocalAgentRuntime(clientFactory: () => client).run(
        agent: const LocalAgentDefinition(
          id: 'a', name: 'Agent', instructions: 'Summarize', model: 'test-model',
        ),
        cancellation: LocalAgentRunCancellation(),
        apiKey: 'test-only-key',
        task: 'Hello',
        includeDocument: false,
        documentText: '',
        mcpAuthorization: '',
        approveMcpCall: (_) async => false,
      );

  test('redirect is rejected without following or resending the request', () async {
    var calls = 0;
    final result = await run(MockClient((request) async {
      calls++;
      expect(request.followRedirects, isFalse);
      expect(request.url.host, 'api.openai.com');
      return http.Response('', 307, headers: {
        'location': 'https://example.com/redirect',
      });
    }));
    expect(calls, 1);
    expect(result.status, LocalAgentRunStatus.rejected);
    expect(result.httpStatus, 307);
  });

  test('oversized response is uncertain and cannot become preview text', () async {
    final result = await run(MockClient((_) async => http.Response(
      List.filled(maxLocalAgentResponseBytes + 1, 'a').join(), 200,
    )));
    expect(result.status, LocalAgentRunStatus.uncertain);
    expect(result.text, isEmpty);
  });

  test('malformed UTF-8 is uncertain', () async {
    final result = await run(MockClient((_) async =>
      http.Response.bytes([0xff, 0xfe], 200)));
    expect(result.status, LocalAgentRunStatus.uncertain);
  });

  test('valid UTF-8 response preserves Persian text', () async {
    final result = await run(MockClient((_) async => http.Response.bytes(
      utf8.encode(jsonEncode({'status': 'completed', 'output_text': 'سلام'})),
      200,
    )));
    expect(result.status, LocalAgentRunStatus.completed);
    expect(result.text, 'سلام');
  });
}
