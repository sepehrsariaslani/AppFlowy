import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart' as launcher;

import 'feed_media_source.dart';

/// Only known YouTube video URLs are sent to the fixed public oEmbed endpoint.
/// All other providers are inert link cards; no arbitrary HTML, script,
/// cookies, external images, iframe or authenticated network request.
String? feedYouTubeVideoId(Uri uri) {
  if (uri.scheme != 'https' || uri.userInfo.isNotEmpty || uri.port != 443) return null;
  final host = uri.host.toLowerCase();
  String? id;
  if (host == 'youtu.be' && uri.pathSegments.length == 1) {
    id = uri.pathSegments.first;
  } else if (const {'youtube.com', 'www.youtube.com', 'm.youtube.com'}.contains(host)) {
    if (uri.path == '/watch') id = uri.queryParameters['v'];
    if (uri.pathSegments.length == 2 &&
        const {'shorts', 'embed', 'live'}.contains(uri.pathSegments.first)) {
      id = uri.pathSegments.last;
    }
  }
  return id != null && RegExp(r'^[A-Za-z0-9_-]{11}$').hasMatch(id) ? id : null;
}

class FeedEmbedPreview extends StatefulWidget {
  const FeedEmbedPreview({super.key, required this.url, required this.isEmbed,
    required this.interactive, required this.authorize,});
  final String url;
  final bool isEmbed, interactive;
  final Future<bool> Function() authorize;

  @override
  State<FeedEmbedPreview> createState() => _FeedEmbedPreviewState();
}

class _FeedEmbedPreviewState extends State<FeedEmbedPreview> {
  HttpClient? _client;
  String? _title, _author;
  bool _busy = false, _failed = false;
  int _revision = 0;

  @override
  void didUpdateWidget(covariant FeedEmbedPreview oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.url != widget.url || oldWidget.interactive != widget.interactive) {
      _revision++;
      _client?.close(force: true);
      _title = null;
      _author = null;
      _busy = false;
      _failed = false;
    }
  }

  Future<void> _loadMetadata(String id) async {
    if (_busy || !widget.interactive) return;
    final revision = ++_revision;
    bool current() => mounted && widget.interactive && revision == _revision;
    setState(() { _busy = true; _failed = false; _title = null; _author = null; });
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 8);
    _client = client;
    try {
      if (!await widget.authorize() || !current()) throw StateError('unavailable');
      final canonical = Uri.https('www.youtube.com', '/watch', {'v': id});
      final endpoint = Uri.https('www.youtube.com', '/oembed', {
        'url': canonical.toString(), 'format': 'json',
      });
      final request = await client.getUrl(endpoint).timeout(const Duration(seconds: 8));
      request.followRedirects = false;
      final response = await request.close().timeout(const Duration(seconds: 8));
      if (response.statusCode != 200 || response.contentLength > 65536) {
        throw StateError('metadata unavailable');
      }
      final bytes = <int>[];
      await for (final part in response.timeout(const Duration(seconds: 8))) {
        if (!current() || bytes.length + part.length > 65536) {
          throw StateError('metadata limit');
        }
        bytes.addAll(part);
      }
      final data = jsonDecode(utf8.decode(bytes));
      if (data is! Map || data['title'] is! String ||
          !await widget.authorize() || !current()) {
        throw StateError('unavailable');
      }
      setState(() {
        _title = String.fromCharCodes((data['title'] as String).runes.take(200));
        final author = data['author_name'];
        _author = author is String ? String.fromCharCodes(author.runes.take(100)) : null;
      });
    } catch (_) {
      if (current()) setState(() => _failed = true);
    } finally {
      client.close(force: true);
      if (current()) {
        _client = null;
        setState(() => _busy = false);
      }
    }
  }

  Future<void> _open(Uri uri) async {
    try {
      if (!widget.interactive || !await widget.authorize() || !mounted) return;
      if (!await launcher.launchUrl(uri, mode: launcher.LaunchMode.externalApplication)) {
        throw StateError('open failed');
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          SnackBar(content: Text('databaseFeed.referenceUnavailable'.tr())),);
      }
    }
  }

  @override
  void dispose() {
    _revision++;
    _client?.close(force: true);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final uri = FeedMediaSource.webUri(widget.url);
    final videoId = uri == null ? null : feedYouTubeVideoId(uri);
    final host = uri?.host ?? 'databaseFeed.referenceUnavailable'.tr();
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(border: Border.all(color: theme.dividerColor),
        borderRadius: BorderRadius.circular(8),),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Icon(videoId != null ? Icons.play_circle_outline :
            widget.isEmbed ? Icons.web_asset : Icons.link, size: 20,),
          const SizedBox(width: 8),
          Expanded(child: Text(_title ?? host, maxLines: 2,
            overflow: TextOverflow.ellipsis, style: theme.textTheme.titleSmall,),),
        ],),
        if (_author != null) Text(_author!, style: theme.textTheme.bodySmall),
        if (uri != null) Text(host, maxLines: 1, overflow: TextOverflow.ellipsis,
          style: theme.textTheme.bodySmall,),
        if (widget.interactive && uri != null)
          Wrap(spacing: 8, runSpacing: 4, children: [
            if (videoId != null)
              TextButton.icon(
                onPressed: _busy ? null : () => _loadMetadata(videoId),
                icon: const Icon(Icons.info_outline, size: 16),
                label: Text('databaseFeed.loadEmbedInfo'.tr()),
              ),
            TextButton.icon(onPressed: () => _open(uri),
              icon: const Icon(Icons.open_in_new, size: 16),
              label: Text('databaseFeed.openLink'.tr()),),
          ],),
        if (_busy) const LinearProgressIndicator(),
        if (_failed) Text('databaseFeed.embedInfoUnavailable'.tr()),
      ],),
    );
  }
}
