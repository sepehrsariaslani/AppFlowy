import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:appflowy/env/cloud_env.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/settings/application_data_storage.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:path/path.dart' as p;

/// Shared, fail-closed attachment resolver for Feed. The URL type is persisted
/// metadata, not permission to read an arbitrary file or send credentials.
class FeedMediaSource {
  const FeedMediaSource(this.url, this.type, this.profile);

  final String url;
  final FileUploadTypePB type;
  final UserProfilePB? profile;

  static Uri? webUri(String url) {
    if (url.length > 8192) return null;
    final uri = Uri.tryParse(url);
    if (uri == null || !['https', 'http'].contains(uri.scheme) ||
        uri.host.isEmpty || uri.userInfo.isNotEmpty) {
      return null;
    }
    return uri;
  }

  Future<File?> localFile() async {
    if (type != FileUploadTypePB.LocalFile) return null;
    final result = await UserBackendService.getCurrentUserProfile();
    final user = result.fold((value) => value, (_) => null);
    if (user == null || user.id != profile?.id ||
        (user.userAuthType != AuthTypePB.Local &&
            user.workspaceType != WorkspaceTypePB.LocalW)) {
      return null;
    }
    final path = url.startsWith('file:') ? Uri.parse(url).toFilePath() : url;
    if (!p.isAbsolute(path)) return null;
    final root = await getIt<ApplicationDataStorage>().getPath();
    final resolved = await File(path).resolveSymbolicLinks();
    final realRoot = await Directory(root).resolveSymbolicLinks();
    for (final folder in ['images', 'files']) {
      final directory = Directory(p.join(realRoot, folder));
      if (!await directory.exists()) continue;
      final resolvedRoot = await directory.resolveSymbolicLinks();
      // The managed directory itself must not redirect outside app storage.
      if (p.isWithin(realRoot, resolvedRoot) &&
          p.isWithin(resolvedRoot, resolved) &&
          await FileSystemEntity.type(resolved) == FileSystemEntityType.file) {
        return File(resolved);
      }
    }
    return null;
  }

  Future<String?> cloudToken(Uri uri) async {
    if (type != FileUploadTypePB.CloudFile) return null;
    final base = webUri(getIt<AppFlowyCloudSharedEnv>().appflowyCloudConfig.base_url);
    if (base == null || uri.scheme != base.scheme || uri.host != base.host ||
        uri.port != base.port) {
      return null;
    }
    final segments = uri.pathSegments;
    final storage = segments.indexOf('file_storage');
    if (storage < 1 || segments[storage - 1] != 'api' ||
        storage + 2 >= segments.length ||
        segments.skip(storage + 2).every((segment) => segment != 'blob') ||
        segments.any((segment) => segment == '..' || segment == '.' ||
            segment.contains('/') || segment.contains('\\'),)) {
      return null;
    }
    final workspaceResult = await UserBackendService.getCurrentWorkspace();
    final workspace = workspaceResult.fold((value) => value, (_) => null);
    if (workspace == null || segments[storage + 1] != workspace.id) return null;
    final userResult = await UserBackendService.getCurrentUserProfile();
    final user = userResult.fold((value) => value, (_) => null);
    if (user == null || user.id != profile?.id) return null;
    final raw = jsonDecode(user.token);
    if (raw is! Map || raw['access_token'] is! String) return null;
    final token = raw['access_token'] as String;
    return token.isEmpty ? null : token;
  }

  /// Bound response size and runtime; never follow authenticated redirects.
  /// The caller owns [client] and must close it on cancellation or completion.
  Future<Uint8List?> read({
    required HttpClient client,
    required int maxBytes,
    required bool Function() active,
    Duration timeout = const Duration(seconds: 30),
  }) async {
    try {
      return await (() async {
        if (!active()) return null;
        Stream<List<int>> stream;
        if (type == FileUploadTypePB.LocalFile) {
          final file = await localFile();
          if (file == null || await file.length() > maxBytes || !active()) return null;
          stream = file.openRead();
        } else {
          final uri = webUri(url);
          if (uri == null) return null;
          String? token;
          if (type == FileUploadTypePB.CloudFile) {
            token = await cloudToken(uri);
            if (token == null) return null;
          } else if (type != FileUploadTypePB.NetworkFile) {
            return null;
          }
          if (!active()) return null;
          final request = await client.getUrl(uri);
          request.followRedirects = false;
          if (token != null) {
            request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
          }
          final response = await request.close();
          if (response.statusCode != 200 || response.contentLength > maxBytes) return null;
          stream = response;
        }
        final bytes = BytesBuilder(copy: false);
        await for (final chunk in stream) {
          if (!active() || bytes.length + chunk.length > maxBytes) return null;
          bytes.add(chunk);
        }
        return bytes.takeBytes();
      })().timeout(timeout);
    } catch (_) {
      return null;
    }
  }
}
