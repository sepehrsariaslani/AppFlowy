import 'dart:convert';
import 'dart:io';

import 'package:appflowy/plugins/document/application/document_service.dart';

import 'package:appflowy/core/notification/folder_notification.dart';
import 'package:appflowy/env/backend_env.dart';
import 'package:appflowy/env/cloud_env.dart';
import 'package:appflowy/startup/launch_configuration.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/startup/tasks/deeplink/login_deeplink_handler.dart';
import 'package:appflowy/user/application/auth/backend_auth_service.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/notification.pbenum.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/workspace.pb.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _TestApp implements EntryPoint {
  @override
  Widget create(LaunchConfiguration config) => const SizedBox.shrink();
}

// This test changes a deliberately marked disposable view. Never use real data.
void main() {
  test(
    'independent native session reads offline document content from Cloud',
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

      final probePath = env['APPFLOWY_NATIVE_CLOUD_DOCUMENT_PROBE'];
      if (probePath == null || !File(probePath).isAbsolute) {
        fail('An absolute document probe path is required.');
      }
      final documentProbe = jsonDecode(
        await File(probePath).readAsString(),
      ) as Map<String, dynamic>;
      final documentId = documentProbe['document'] as String;
      final textId = documentProbe['text'] as String;
      final expected = documentProbe['value'] as String;
      if (!uuid.hasMatch(documentId) ||
          !expected.startsWith('P05 offline document native-session-')) {
        fail('Invalid isolated document probe');
      }
      final docs = DocumentService();
      var found = false;
      for (var attempt = 0; attempt < 450; attempt++) {
        final result = await docs.openDocument(documentId: documentId);
        if (result.isSuccess &&
            result.fold(
              (d) => (d.meta.textMap[textId] ?? '').contains(expected),
              (_) => false,
            )) {
          found = true;
          break;
        }
        await Future<void>.delayed(const Duration(milliseconds: 200));
      }
      expect(
        found,
        isTrue,
        reason: 'second device receives offline document content',
      );
    },
    skip: Platform.environment['APPFLOWY_ALLOW_NATIVE_CLOUD_TEST'] != 'yes',
    timeout: const Timeout(Duration(minutes: 4)),
  );
}
