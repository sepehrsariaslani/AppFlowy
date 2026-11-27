import 'dart:async';
import 'dart:collection';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:appflowy/env/cloud_env.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/settings/application_data_storage.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:path/path.dart' as p;

/// A read-only Feed image. Authenticated requests never follow redirects and
/// only target the configured Cloud origin. Local images must resolve inside
/// the application's managed storage (including after resolving symlinks).
class FeedMediaImage extends StatefulWidget {
  const FeedMediaImage({
    super.key,
    required this.url,
    required this.uploadType,
    this.userProfile,
    this.height = 180,
  });

  final String url;
  final FileUploadTypePB uploadType;
  final UserProfilePB? userProfile;
  final double height;

  @override
  State<FeedMediaImage> createState() => _FeedMediaImageState();
}

class _FeedMediaImageState extends State<FeedMediaImage> {
  int _generation = 0;
  late Future<Uint8List?> _image = _schedule();
  HttpClient? _client;
  static const _maxBytes = 12 * 1024 * 1024;
  static const _timeout = Duration(seconds: 15);

  @override
  void didUpdateWidget(covariant FeedMediaImage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.url != oldWidget.url ||
        widget.uploadType != oldWidget.uploadType ||
        widget.userProfile?.id != oldWidget.userProfile?.id ||
        widget.userProfile?.token != oldWidget.userProfile?.token) {
      _client?.close(force: true);
      _image = _schedule();
    }
  }

  @override
  void dispose() {
    _generation++;
    _client?.close(force: true);
    super.dispose();
  }

  Future<Uint8List?> _schedule() {
    final generation = ++_generation;
    return _FeedMediaQueue.run(() async {
      if (!mounted || generation != _generation) return null;
      return _load(generation);
    });
  }

  Future<Uint8List?> _load(int generation) async {
    final url = widget.url;
    final type = widget.uploadType;
    final profile = widget.userProfile;
    try {
      if (type == FileUploadTypePB.LocalFile) {
        if (profile == null ||
            (profile.userAuthType != AuthTypePB.Local &&
                profile.workspaceType != WorkspaceTypePB.LocalW)) return null;
        final path = url.startsWith('file:')
            ? Uri.parse(url).toFilePath() : url;
        if (!p.isAbsolute(path)) return null;
        final root = await getIt<ApplicationDataStorage>().getPath();
        final file = File(path);
        final resolved = await file.resolveSymbolicLinks();
        var allowed = false;
        for (final folder in ['images', 'files']) {
          final directory = Directory(p.join(root, folder));
          if (!await directory.exists()) continue;
          final resolvedRoot = await directory.resolveSymbolicLinks();
          if (p.isWithin(resolvedRoot, resolved)) allowed = true;
        }
        if (!allowed) return null;
        final safeFile = File(resolved);
        if (await safeFile.length() > _maxBytes) return null;
        if (!mounted || generation != _generation) return null;
        final bytes = BytesBuilder(copy: false);
        await for (final chunk in safeFile.openRead()) {
          if (bytes.length + chunk.length > _maxBytes ||
              !mounted || generation != _generation) return null;
          bytes.add(chunk);
        }
        return bytes.takeBytes();
      }

      final uri = Uri.tryParse(url);
      if (uri == null || !['https', 'http'].contains(uri.scheme) ||
          uri.host.isEmpty || uri.userInfo.isNotEmpty) return null;
      String? token;
      if (type == FileUploadTypePB.CloudFile) {
        final base = Uri.tryParse(getIt<AppFlowyCloudSharedEnv>()
            .appflowyCloudConfig.base_url);
        if (base == null || base.host.isEmpty ||
            uri.scheme != base.scheme || uri.host != base.host ||
            uri.port != base.port ||
            !uri.pathSegments.contains('file_storage') ||
            !uri.pathSegments.contains('blob')) return null;
        final currentWorkspace = await UserBackendService.getCurrentWorkspace();
        final workspace = currentWorkspace.fold((value) => value, (_) => null);
        if (workspace == null || !uri.pathSegments.contains(workspace.id)) return null;
        final currentProfile = await UserBackendService.getCurrentUserProfile();
        final user = currentProfile.fold((value) => value, (_) => null);
        if (user == null || user.id != profile?.id) return null;
        final raw = jsonDecode(user.token);
        if (raw is! Map || raw['access_token'] is! String) return null;
        token = raw['access_token'] as String;
        if (token.isEmpty) return null;
      } else if (type != FileUploadTypePB.NetworkFile) {
        return null;
      }
      if (!mounted || generation != _generation) return null;
      final client = HttpClient()..connectionTimeout = _timeout;
      _client = client;
      try {
        return await (() async {
          final request = await client.getUrl(uri);
          request.followRedirects = false;
          if (token != null) {
            request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
          }
          final response = await request.close();
          if (response.statusCode != 200 ||
              response.contentLength > _maxBytes) return null;
          final bytes = BytesBuilder(copy: false);
          await for (final chunk in response) {
            if (bytes.length + chunk.length > _maxBytes ||
                !mounted || generation != _generation) return null;
            bytes.add(chunk);
          }
          return bytes.takeBytes();
        })().timeout(_timeout);
      } finally {
        client.close(force: true);
        if (identical(_client, client)) _client = null;
      }
    } catch (_) {
      return null;
    }
  }

  Widget _unavailable(BuildContext context) => Center(
    child: Text('databaseFeed.mediaUnavailable'.tr(),
      style: Theme.of(context).textTheme.bodySmall),
  );

  @override
  Widget build(BuildContext context) => SizedBox(
    height: widget.height,
    width: double.infinity,
    child: FutureBuilder<Uint8List?>(
      future: _image,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator.adaptive(strokeWidth: 2));
        }
        final bytes = snapshot.data;
        if (bytes == null || bytes.isEmpty) return _unavailable(context);
        return Image.memory(bytes, fit: BoxFit.contain, cacheWidth: 960,
          errorBuilder: (_, __, ___) => _unavailable(context));
      },
    ),
  );
}

/// Avoid opening a connection for every off-screen image at once.
class _FeedMediaQueue {
  static final _pending = Queue<Future<void> Function()>();
  static int _active = 0;

  static Future<Uint8List?> run(Future<Uint8List?> Function() task) {
    final done = Completer<Uint8List?>();
    _pending.add(() async {
      try {
        done.complete(await task());
      } catch (_) {
        done.complete(null);
      }
    });
    _drain();
    return done.future;
  }

  static void _drain() {
    while (_active < 4 && _pending.isNotEmpty) {
      _active++;
      unawaited(_pending.removeFirst()().whenComplete(() {
        _active--;
        _drain();
      }));
    }
  }
}
