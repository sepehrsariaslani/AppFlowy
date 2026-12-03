import 'dart:convert';
import 'dart:io';

import 'package:appflowy/plugins/document/application/document_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pbenum.dart';

import 'package:appflowy/core/notification/folder_notification.dart';
import 'package:appflowy/env/backend_env.dart';
import 'package:appflowy/env/cloud_env.dart';
import 'package:appflowy/startup/launch_configuration.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/startup/tasks/deeplink/login_deeplink_handler.dart';
import 'package:appflowy/user/application/auth/backend_auth_service.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/notification.pbenum.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/workspace.pb.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _RealHttpOverrides extends HttpOverrides {}

class _TestApp implements EntryPoint {
  @override
  Widget create(LaunchConfiguration config) => const SizedBox.shrink();
}

// This test changes a deliberately marked disposable view. Never use real data.
void main() {
  test(
    'native SDK preserves offline view edits across logout and login',
    () async {
      final env = Platform.environment;
      final fixtureDir = env['APPFLOWY_NATIVE_CLOUD_FIXTURE'];
      final library = env['APPFLOWY_NATIVE_CLOUD_LIBRARY'];
      final base = Uri.tryParse(env['APPFLOWY_NATIVE_CLOUD_URL'] ?? '');
      if (fixtureDir == null ||
          !Directory(fixtureDir).isAbsolute ||
          library == null ||
          !File(library).isAbsolute ||
          base == null ||
          base.scheme != 'http' ||
          base.host != '127.0.0.1' ||
          !base.hasPort ||
          base.path.isNotEmpty ||
          base.hasQuery ||
          base.hasFragment ||
          base.userInfo.isNotEmpty) {
        fail(
          'An absolute fixture, native library and literal loopback URL are required.',
        );
      }
      final account =
          jsonDecode(await File('$fixtureDir/owner.json').readAsString())
              as Map<String, dynamic>;
      final fixture =
          jsonDecode(await File('$fixtureDir/fixture.json').readAsString())
              as Map<String, dynamic>;
      final email = account['email'];
      final password = account['password'];
      final workspace = fixture['workspace'];
      final viewId = fixture['grid_view'];
      final marker = fixture['marker'];
      final uuid = RegExp(
        r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
        caseSensitive: false,
      );
      if (email is! String ||
          !email.endsWith('@example.invalid') ||
          password is! String ||
          workspace is! String ||
          !uuid.hasMatch(workspace) ||
          viewId is! String ||
          !uuid.hasMatch(viewId) ||
          marker is! String ||
          !RegExp(r'^[0-9a-f]{32}$').hasMatch(marker)) {
        fail('Invalid disposable fixture.');
      }

      final originalDirectory = Directory.current;
      final session = await Directory(fixtureDir).createTemp('native-session-');
      final sandbox = await Directory('${session.path}/.sandbox').create();
      await Link('${sandbox.path}/libdart_ffi.dylib').create(library);
      Directory.current = session;
      addTearDown(() => Directory.current = originalDirectory);
      TestWidgetsFlutterBinding.ensureInitialized();
      const channel = MethodChannel('plugins.flutter.io/path_provider');
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, (_) async => session.path);
      SharedPreferences.setMockInitialValues({});

      await FlowyRunner.run(
        _TestApp(),
        IntegrationMode.unitTest,
        didInitGetItCallback: () async {
          await getIt.unregister<AppFlowyCloudSharedEnv>();
          getIt.registerFactory<AppFlowyCloudSharedEnv>(
            () => AppFlowyCloudSharedEnv(
              authenticatorType: AuthenticatorType.appflowyCloud,
              appflowyCloudConfig: AppFlowyCloudConfiguration(
                base_url: base.toString(),
                ws_base_url: 'ws://${base.host}:${base.port}/ws/v1',
                gotrue_url: '$base/gotrue',
                enable_sync_trace: false,
                base_web_domain: base.toString(),
              ),
            ),
          );
        },
        rustEnvsBuilder: () => {'RUST_LOG': 'error'},
      );
      final stopwatch = Stopwatch()..start();
      final states = <String>[];
      final listener = FolderNotificationListener(
        objectId: workspace,
        handler: (ty, result) {
          if (ty == FolderNotification.DidUpdateFolderSyncUpdate) {
            result.fold(
              (bytes) {
                final state = FolderSyncStatePB.fromBuffer(bytes);
                states.add(
                  '${stopwatch.elapsedMilliseconds}ms:syncing=${state.isSyncing},finished=${state.isFinish}',
                );
              },
              (_) =>
                  states.add('${stopwatch.elapsedMilliseconds}ms:state-error'),
            );
          }
        },
      );
      addTearDown(() async {
        await listener.stop();
        debugPrint('Folder sync states: ${states.join('; ')}');
      });
      final auth = BackendAuthService(AuthTypePB.Server);
      final signIn =
          await auth.signInWithEmailPassword(email: email, password: password);
      expect(signIn.isSuccess, isTrue, reason: 'native test login');
      final token = signIn.fold(
        (value) => value,
        (_) => throw StateError('Test login failed'),
      );
      final fragment = Uri(
        queryParameters: {
          'access_token': token.accessToken,
          'refresh_token': token.refreshToken,
          'expires_at': token.expiresAt.toString(),
          'expires_in': token.expiresIn.toString(),
          'token_type': token.tokenType,
        },
      ).query;
      final login = await LoginDeepLinkHandler().handle(
        uri: Uri.parse('appflowy-flutter://login-callback#$fragment'),
        onStateChange: (_, __) {},
      );
      expect(login.isSuccess, isTrue, reason: 'native session initialization');
      expect(
        (await UserBackendService.getCurrentUserProfile()).isSuccess,
        isTrue,
      );

      final uri = Uri.parse('$base/api/workspace/$workspace/page-view/$viewId');
      final client = HttpOverrides.runWithHttpOverrides(
        () => HttpClient(),
        _RealHttpOverrides(),
      );
      addTearDown(() => client.close(force: true));
      var accessToken = token.accessToken;
      Future<Map<String, dynamic>> http(
        String method, [
        Map<String, dynamic>? body,
      ]) async {
        final request = await client.openUrl(method, uri);
        request.headers.set('Authorization', 'Bearer $accessToken');
        request.headers.contentType = ContentType.json;
        if (body != null) request.write(jsonEncode(body));
        final response = await request.close();
        final data = jsonDecode(await response.transform(utf8.decoder).join())
            as Map<String, dynamic>;
        expect(response.statusCode, 200);
        expect(data['code'], 0);
        return data;
      }

      final initial = await http('GET');
      final initialView = (initial['data'] as Map<String, dynamic>)['view']
          as Map<String, dynamic>;
      final extra = initialView['extra'];
      if (extra is! Map || extra['p05_test_marker'] != marker) {
        fail('Refusing to modify an unmarked view.');
      }
      var readable = false;
      for (var attempt = 0; attempt < 100; attempt++) {
        if ((await ViewBackendService.getView(viewId)).isSuccess) {
          readable = true;
          break;
        }
        await Future<void>.delayed(const Duration(milliseconds: 200));
      }
      expect(
        readable,
        isTrue,
        reason: 'test view is visible to the native SDK',
      );

      final runId = session.path.split(Platform.pathSeparator).last;
      final nativeName = 'P05 native $runId';
      final webName = 'P05 web $runId';
      states.add('${stopwatch.elapsedMilliseconds}ms:before-native-write');
      expect(
        (await ViewBackendService.updateView(
          viewId: viewId,
          name: nativeName,
        ))
            .isSuccess,
        isTrue,
      );
      var cloudSawNative = false;
      for (var attempt = 0; attempt < 450; attempt++) {
        final result = await http('GET');
        final view = (result['data'] as Map<String, dynamic>)['view']
            as Map<String, dynamic>;
        if (view['name'] == nativeName) {
          cloudSawNative = true;
          break;
        }
        await Future<void>.delayed(const Duration(milliseconds: 200));
      }
      expect(cloudSawNative, isTrue, reason: 'cloud receives native rename');
      states.add('${stopwatch.elapsedMilliseconds}ms:cloud-saw-native');
      await http('PATCH', {'name': webName});
      var nativeSawCloud = false;
      for (var attempt = 0; attempt < 450; attempt++) {
        final result = await ViewBackendService.getView(viewId);
        if (result.isSuccess &&
            result.fold((value) => value.name, (_) => '') == webName) {
          nativeSawCloud = true;
          break;
        }
        await Future<void>.delayed(const Duration(milliseconds: 200));
      }
      expect(nativeSawCloud, isTrue, reason: 'native receives cloud rename');

      if (env['APPFLOWY_NATIVE_CLOUD_TEST_LOGOUT'] == 'yes') {
        final controlToken =
            (await File('$fixtureDir/.proxy-control-token').readAsString())
                .trim();
        if (!RegExp(r'^[0-9a-f]{64}$').hasMatch(controlToken)) {
          fail('Invalid local proxy control token.');
        }

        Future<int> socketCount() async {
          final request =
              await client.getUrl(Uri.parse('$base/__test_socket_count'));
          final response = await request.close();
          final data = jsonDecode(await response.transform(utf8.decoder).join())
              as Map<String, dynamic>;
          expect(response.statusCode, 200);
          expect(data['kind'], 'appflowy-local-socket-probe-v1');
          return data['open'] as int;
        }

        Future<void> setSocketBlocked(bool value) async {
          final request = await client.postUrl(
            Uri.parse('$base/__test_set_websocket_block'),
          );
          request.headers.set('x-appflowy-test-token', controlToken);
          request.headers.contentType = ContentType.json;
          request.write(jsonEncode({'blocked': value}));
          final response = await request.close();
          final data = jsonDecode(await response.transform(utf8.decoder).join())
              as Map<String, dynamic>;
          expect(response.statusCode, 200);
          expect(data['blocked'], value);
        }

        expect(
          await socketCount(),
          greaterThan(0),
          reason: 'socket open before sign out',
        );
        final created = await ViewBackendService.createView(
          layoutType: ViewLayoutPB.Document,
          parentViewId: workspace,
          name: 'P05 disposable document $runId',
        );
        expect(created.isSuccess, isTrue, reason: 'create isolated document');
        final documentId = created.fold((value) => value.id, (_) => '');
        final docs = DocumentService();
        final opened = await docs.openDocument(documentId: documentId);
        expect(opened.isSuccess, isTrue, reason: 'open isolated document');
        final document = opened.fold(
          (value) => value,
          (_) => throw StateError('Document unavailable'),
        );
        final textId = document.blocks.values
            .firstWhere((b) => b.externalId.isNotEmpty)
            .externalId;
        await Future<void>.delayed(const Duration(seconds: 20));
        await setSocketBlocked(true);
        var disconnected = false;
        for (var attempt = 0; attempt < 50; attempt++) {
          if (await socketCount() == 0) {
            disconnected = true;
            break;
          }
          await Future<void>.delayed(const Duration(milliseconds: 200));
        }
        expect(disconnected, isTrue, reason: 'test proxy blocks websocket');

        final offlineText = 'P05 offline document $runId';
        final probeFile = File('${session.path}/document-probe.json');
        await probeFile.create(exclusive: true);
        await probeFile.writeAsString(
          jsonEncode({
            'document': documentId,
            'text': textId,
            'value': offlineText,
          }),
        );
        debugPrint('Document probe: ${probeFile.path}');
        expect(
          (await docs.updateExternalText(
            documentId: documentId,
            textId: textId,
            delta: jsonEncode([
              {'insert': offlineText},
            ]),
          ))
              .isSuccess,
          isTrue,
        );
        final docOffline = await docs.getDocument(documentId: documentId);
        expect(
          docOffline
              .fold((d) => d.meta.textMap[textId] ?? '', (_) => '')
              .contains(offlineText),
          isTrue,
          reason: 'document text saved locally offline',
        );
        final offlineName = 'P05 offline $runId';
        expect(
          (await ViewBackendService.updateView(
            viewId: viewId,
            name: offlineName,
          ))
              .isSuccess,
          isTrue,
          reason: 'save view metadata locally while disconnected',
        );
        final localOffline = await ViewBackendService.getView(viewId);
        expect(
          localOffline.isSuccess &&
              localOffline.fold((value) => value.name, (_) => '') ==
                  offlineName,
          isTrue,
          reason: 'offline metadata is readable locally',
        );
        final remoteOffline = await http('GET');
        final remoteView = (remoteOffline['data']
            as Map<String, dynamic>)['view'] as Map<String, dynamic>;
        expect(
          remoteView['name'],
          webName,
          reason: 'offline metadata has not reached Cloud yet',
        );

        expect((await UserBackendService.signOut()).isSuccess, isTrue);
        var closed = false;
        for (var attempt = 0; attempt < 50; attempt++) {
          if (await socketCount() == 0) {
            closed = true;
            break;
          }
          await Future<void>.delayed(const Duration(milliseconds: 200));
        }
        expect(closed, isTrue, reason: 'socket closes after local sign out');
        await Future<void>.delayed(const Duration(seconds: 12));
        expect(await socketCount(), 0, reason: 'old socket stays closed');
        await setSocketBlocked(false);

        final nextLogin = await auth.signInWithEmailPassword(
          email: email,
          password: password,
        );
        expect(nextLogin.isSuccess, isTrue, reason: 'sign in again');
        final nextToken = nextLogin.fold(
          (value) => value,
          (_) => throw StateError('Test login failed'),
        );
        accessToken = nextToken.accessToken;
        final nextFragment = Uri(
          queryParameters: {
            'access_token': nextToken.accessToken,
            'refresh_token': nextToken.refreshToken,
            'expires_at': nextToken.expiresAt.toString(),
            'expires_in': nextToken.expiresIn.toString(),
            'token_type': nextToken.tokenType,
          },
        ).query;
        final nextSession = await LoginDeepLinkHandler().handle(
          uri: Uri.parse('appflowy-flutter://login-callback#$nextFragment'),
          onStateChange: (_, __) {},
        );
        expect(nextSession.isSuccess, isTrue, reason: 'new native session');
        var nextProfileReady = false;
        for (var attempt = 0; attempt < 50; attempt++) {
          if ((await UserBackendService.getCurrentUserProfile()).isSuccess) {
            nextProfileReady = true;
            break;
          }
          await Future<void>.delayed(const Duration(milliseconds: 200));
        }
        expect(nextProfileReady, isTrue, reason: 'new user session is ready');

        String? recoveredName;
        for (var attempt = 0; attempt < 50; attempt++) {
          final localRecovered = await ViewBackendService.getView(viewId);
          if (localRecovered.isSuccess) {
            recoveredName = localRecovered.fold(
              (value) => value.name,
              (_) => null,
            );
            break;
          }
          await Future<void>.delayed(const Duration(milliseconds: 200));
        }
        states.add(
          '${stopwatch.elapsedMilliseconds}ms:post-login-view=$recoveredName',
        );
        expect(
          recoveredName,
          offlineName,
          reason: 'unsent local metadata survives sign out and re-login',
        );
        final reopenedDoc = await docs.openDocument(documentId: documentId);
        expect(
          reopenedDoc.isSuccess,
          isTrue,
          reason: 'document opens after login',
        );
        expect(
          reopenedDoc
              .fold((d) => d.meta.textMap[textId] ?? '', (_) => '')
              .contains(offlineText),
          isTrue,
          reason: 'offline document text survives login',
        );
        var reopened = false;
        for (var attempt = 0; attempt < 150; attempt++) {
          if (await socketCount() > 0) {
            reopened = true;
            break;
          }
          await Future<void>.delayed(const Duration(milliseconds: 200));
        }
        expect(reopened, isTrue, reason: 'new session reconnects');
        var cloudRecovered = false;
        for (var attempt = 0; attempt < 450; attempt++) {
          final result = await http('GET');
          final view = (result['data'] as Map<String, dynamic>)['view']
              as Map<String, dynamic>;
          if (view['name'] == offlineName) {
            cloudRecovered = true;
            break;
          }
          await Future<void>.delayed(const Duration(milliseconds: 200));
        }
        expect(
          cloudRecovered,
          isTrue,
          reason: 'unsent metadata syncs after the next login',
        );
      }
    },
    skip: Platform.environment['APPFLOWY_ALLOW_NATIVE_CLOUD_TEST'] != 'yes',
    timeout: const Timeout(Duration(minutes: 4)),
  );
}
