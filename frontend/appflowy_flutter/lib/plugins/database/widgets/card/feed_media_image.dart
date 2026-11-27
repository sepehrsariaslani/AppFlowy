import 'dart:async';
import 'dart:collection';
import 'dart:io';
import 'dart:typed_data';

import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

import 'feed_media_source.dart';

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
    final client = HttpClient()..connectionTimeout = _timeout;
    _client = client;
    try {
      return await FeedMediaSource(widget.url, widget.uploadType, widget.userProfile)
          .read(client: client, maxBytes: _maxBytes, timeout: _timeout,
            active: () => mounted && generation == _generation);
    } finally {
      client.close(force: true);
      if (identical(_client, client)) _client = null;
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
