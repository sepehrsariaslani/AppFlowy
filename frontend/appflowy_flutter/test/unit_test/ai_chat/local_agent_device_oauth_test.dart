import 'dart:convert';

import 'package:appflowy/plugins/ai_chat/application/local_agent_device_oauth.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  const config = LocalAgentOAuthConfig(
    resourceUrl: 'https://service.example.com/mcp',
    deviceUrl: 'https://service.example.com/device',
    tokenUrl: 'https://service.example.com/token',
    revokeUrl: 'https://service.example.com/revoke',
    clientId: 'public-client',
  );
  test('configuration only permits trusted same-origin endpoints', () {
    expect(config.isValid, isTrue);
    expect(config.allows('https://other.example.com/token'), isFalse);
    expect(config.allows('http://service.example.com/token'), isFalse);
    expect(config.allows('https://service.example.com/token?secret=1'), isFalse);
  });
  test('start rejects verification URI from another origin', () async {
    final client = LocalAgentOAuthClient(config, client: MockClient((req) async {
      expect(req.followRedirects, isFalse);
      return http.Response(jsonEncode({'device_code':'secret','user_code':'code',
        'verification_uri':'https://other.example.com/verify','expires_in':120,}), 200,);
    }),);
    addTearDown(client.close);
    await expectLater(client.start(() => true), throwsA(isA<LocalAgentOAuthError>()));
  });
  test('redirect is rejected without sending credentials to another endpoint', () async {
    var calls = 0;
    final client = LocalAgentOAuthClient(config, client: MockClient((req) async {
      calls++;
      expect(req.followRedirects, isFalse);
      return http.Response('', 307, headers: {
        'location': 'https://other.example.com/device',
      },);
    }),);
    addTearDown(client.close);
    await expectLater(client.start(() => true), throwsA(isA<LocalAgentOAuthError>()));
    expect(calls, 1);
  });

  test('large OAuth responses are rejected', () async {
    final client = LocalAgentOAuthClient(config, client: MockClient((_) async =>
      http.Response(List.filled(65537, 'x').join(), 200),),);
    addTearDown(client.close);
    await expectLater(client.start(() => true), throwsA(isA<LocalAgentOAuthError>()));
  });

  test('a deadline ends the operation and disables further requests', () async {
    var calls = 0;
    final client = LocalAgentOAuthClient(config,
      requestDeadline: const Duration(milliseconds: 5),
      client: MockClient((_) async {
        calls++;
        await Future<void>.delayed(const Duration(milliseconds: 50));
        return http.Response('{}', 200);
      }),);
    addTearDown(client.close);
    await expectLater(client.start(() => true), throwsA(
      isA<LocalAgentOAuthError>().having((error) => error.code, 'code', 'timeout'),
    ),);
    await expectLater(client.start(() => true), throwsA(isA<LocalAgentOAuthError>()));
    expect(calls, 1);
  });

  test('refresh uses provider token endpoint and rotation; revoke sends both tokens', () async {
    final requests = <http.Request>[];
    final client = LocalAgentOAuthClient(config, client: MockClient((req) async {
      requests.add(req);
      if (req.url.path == '/token') {
        expect(req.bodyFields['grant_type'], 'refresh_token');
        return http.Response(jsonEncode({'access_token':'new-access','refresh_token':'new-refresh',
          'token_type':'Bearer','expires_in':3600,}),200,);
      }
      return http.Response('',200);
    }),);
    addTearDown(client.close);
    final old = LocalAgentOAuthToken(accessToken:'old-access',refreshToken:'old-refresh',
      expiresAt:DateTime.now(),);
    final next = await client.refresh(old, () => true);
    expect(next.refreshToken,'new-refresh');
    expect(next.usable,isTrue);
    await client.revoke(next, () => true);
    expect(requests.map((req)=>req.url.path), ['/token','/revoke','/revoke']);
    expect(requests[1].bodyFields['token'],'new-refresh');
    expect(requests[2].bodyFields['token'],'new-access');
  });
  test('expired OAuth grant fails before HTTP', () async {
    final cancellation = LocalAgentRunCancellation();
    final result = await const LocalAgentRuntime().run(
      agent: const LocalAgentDefinition(id:'a',name:'a',instructions:'task',model:'test'),
      cancellation:cancellation,apiKey:'not-real',task:'test',
      includeDocument:false,documentText:'',mcpAuthorization:'',
      approvedConnections:[LocalAgentMcpGrant(label:'one',url:config.resourceUrl,
        allowedTools:['read'],authorization:'token',authorizationExpiresAt:DateTime.now(),),],
      connectionsStillAuthorized:() async=>true,approveMcpCall:(_) async=>false,
    );
    expect(result.status,LocalAgentRunStatus.rejected);
    expect(cancellation.mayHaveReachedProvider,isFalse);
  });
}
