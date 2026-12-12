import 'dart:convert';
import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_web_search.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

Map<String, dynamic> response({String url = 'https://example.com/article',
  int end = 2, bool searched = true,}) => {
  'status': 'completed',
  'output': [
    if (searched) {'type': 'web_search_call', 'status': 'completed'},
    {'type': 'message', 'role': 'assistant', 'content': [
      {'type': 'output_text', 'text': '😀س فارسی', 'annotations': [
        {'type': 'url_citation', 'url': url, 'title': 'Source',
          'start_index': 0, 'end_index': end,},
      ],},
    ],},
  ],
};

void main() {
  test('citation ranges preserve Unicode and provider links', () {
    final answer = parseLocalAgentWebAnswer(response());
    final citation = answer.citations.single;
    expect(answer.text.substring(citation.start, citation.end), '😀س');
    expect(citation.url.host, 'example.com');
  });

  test('unsafe links, missing search and invalid ranges fail closed', () {
    for (final data in [
      response(url: 'javascript:alert(1)'),
      response(url: 'https://user@example.com'),
      response(end: 200),
      response(searched: false),
    ]) {
      expect(() => parseLocalAgentWebAnswer(data), throwsFormatException);
    }
  });

  Future<LocalAgentRunResult> run(http.Client client, {bool document = false,
    bool allowed = true, List<String> domains = const [],}) => LocalAgentRuntime(clientFactory: () => client).run(
      agent: const LocalAgentDefinition(id: 'research', name: 'Research',
        instructions: 'Research public information', model: 'test-model',),
      cancellation: LocalAgentRunCancellation(), apiKey: 'test-only',
      task: 'Public question', includeDocument: document,
      documentText: document ? 'Private document' : '',
      approvedPublicWebSearch: true, approvedSearchDomains: domains,
      requestStillAuthorized: () async => allowed,
      mcpAuthorization: '', approveMcpCall: (_) async => false,
    );

  test('explicit search adds the real tool and returns citations', () async {
    final result = await run(MockClient((request) async {
      final body = jsonDecode(request.body) as Map;
      expect(body['tools'], [{'type': 'web_search'}]);
      expect(body['store'], isFalse);
      expect(request.body, isNot(contains('Private document')));
      return http.Response.bytes(utf8.encode(jsonEncode(response())), 200);
    }),);
    expect(result.status, LocalAgentRunStatus.completed);
    expect(result.webAnswer?.citations.length, 1);
  });

  test('copy preserves inline citation numbers and full source URL', () {
    final answer = parseLocalAgentWebAnswer(response());
    final copied = exportLocalAgentWebAnswer(answer, sourcesLabel: 'منابع');
    expect(copied, contains('😀س [1] فارسی'));
    expect(copied, contains('منابع\n[1] https://example.com/article'));
  });

  test('ordinary runs reject an unexpected external search response', () async {
    final result = await LocalAgentRuntime(clientFactory: () => MockClient((req) async {
      final body = jsonDecode(req.body) as Map;
      expect(body.containsKey('tools'), isFalse);
      return http.Response.bytes(utf8.encode(jsonEncode(response())), 200);
    }),).run(
      agent: const LocalAgentDefinition(id: 'a', name: 'a', instructions: 'test', model: 'test'),
      cancellation: LocalAgentRunCancellation(), apiKey: 'test-only',
      task: 'test', includeDocument: false, documentText: '',
      mcpAuthorization: '', approveMcpCall: (_) async => false,
    );
    expect(result.status, LocalAgentRunStatus.uncertain);
    expect(result.inspectBeforeNextRun, isTrue);
    expect(result.text, isEmpty);
  });

  test('domain filters reject malformed values and suffix spoofing', () {
    expect(parseLocalAgentSearchDomains(' Example.com, NEWS.example.org '),
      ['example.com', 'news.example.org'],);
    for (final value in ['https://example.com', '*.example.com', '127.0.0.1',
      'example.com:443', 'example.com,example.com', 'service.local',]) {
      expect(() => parseLocalAgentSearchDomains(value), throwsFormatException);
    }
    expect(() => parseLocalAgentWebAnswer(
      response(url: 'https://notexample.com/a'), allowedDomains: ['example.com'],),
      throwsFormatException,);
    expect(parseLocalAgentWebAnswer(
      response(url: 'https://news.example.com/a'), allowedDomains: ['example.com'],)
      .citations.single.url.host, 'news.example.com',);
  });

  test('approved domains are passed to the actual tool configuration', () async {
    final result = await run(MockClient((request) async {
      final body = jsonDecode(request.body) as Map;
      expect(body['tools'], [{'type': 'web_search',
        'filters': {'allowed_domains': ['example.com']},}]);
      return http.Response.bytes(utf8.encode(jsonEncode(response())), 200);
    }), domains: ['example.com'],);
    expect(result.status, LocalAgentRunStatus.completed);
  });

  test('private context or revoked authorization never reaches search provider', () async {
    for (final (document, allowed) in [(true, true), (false, false)]) {
      final result = await run(MockClient((_) async {
        fail('Unexpected HTTP request');
      }), document: document, allowed: allowed,);
      expect(result.status, isNot(LocalAgentRunStatus.completed));
    }
  });
}
