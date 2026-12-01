import 'dart:convert';

import 'package:appflowy/plugins/document/presentation/editor_plugins/link_preview/custom_link_parser.dart';
import 'package:appflowy_backend/log.dart';
// ignore: depend_on_referenced_packages
import 'package:html/parser.dart' as html_parser;
import 'package:http/http.dart' as http;

import '../notion_media_url.dart';

abstract class LinkInfoParser {
  Future<LinkInfo?> parse(
    Uri link, {
    Duration timeout = const Duration(seconds: 8),
    Map<String, String>? headers,
  });

  static String formatUrl(String url) {
    return parseNotionMediaUrl(url, allowMissingScheme: true)?.toString() ?? url;
  }
}

class DefaultParser implements LinkInfoParser {
  DefaultParser({http.Client? client}) : _client = client;

  final http.Client? _client;
  static const maxPreviewBytes = 1024 * 1024;

  @override
  Future<LinkInfo?> parse(
    Uri link, {
    Duration timeout = const Duration(seconds: 8),
    Map<String, String>? headers,
  }) async {
    if (parseNotionMediaUrl(link.toString()) == null) return null;
    final client = _client ?? http.Client();
    try {
      return await _load(client, link, headers).timeout(timeout);
    } catch (e) {
      // Do not log the URL: links can contain private query parameters.
      Log.error('Unable to load link preview: ${e.runtimeType}');
      return null;
    } finally {
      if (_client == null) client.close();
    }
  }

  Future<LinkInfo?> _load(
    http.Client client,
    Uri link,
    Map<String, String>? headers,
  ) async {
    final request = http.Request('GET', link);
    request.headers['Accept'] = 'text/html, application/xhtml+xml';
    if (headers != null) request.headers.addAll(headers);
    final response = await client.send(request);
    final type = response.headers['content-type']?.toLowerCase();
    final mime = type?.split(';').first.trim();
    if (response.statusCode != 200 ||
        (mime != null && mime != 'text/html' && mime != 'application/xhtml+xml') ||
        (response.contentLength ?? 0) > maxPreviewBytes) {
      // Cancel rather than downloading a large or unsupported response.
      await response.stream.listen((_) {}).cancel();
      return null;
    }
    final bytes = <int>[];
    await for (final chunk in response.stream) {
      if (bytes.length + chunk.length > maxPreviewBytes) return null;
      bytes.addAll(chunk);
    }
    final latin = type?.contains('charset=iso-8859-1') == true ||
        type?.contains('charset=latin-1') == true;
    final body = latin ? latin1.decode(bytes) : utf8.decode(bytes, allowMalformed: true);
    return parseLinkMetadata(body, link);
  }
}

/// Parse HTML metadata without executing scripts or loading embedded resources.
LinkInfo parseLinkMetadata(String html, Uri page) {
  final document = html_parser.parse(html);
  String? clean(String? value, int limit) {
    final text = value?.replaceAll(RegExp(r'\s+'), ' ').trim();
    if (text == null || text.isEmpty) return null;
    return String.fromCharCodes(text.runes.take(limit));
  }

  String? meta(String selector) =>
      document.querySelector(selector)?.attributes['content'];

  String? resolve(String? value) {
    if (value == null || value.trim().isEmpty) return null;
    final uri = Uri.tryParse(value.trim());
    if (uri == null) return null;
    return parseNotionMediaUrl(page.resolveUri(uri).toString())?.toString();
  }

  return LinkInfo(
    url: page.toString(),
    siteName: clean(meta('meta[property="og:site_name"]'), 160),
    title: clean(meta('meta[property="og:title"]'), 300) ??
        clean(meta('meta[name="twitter:title"]'), 300) ??
        clean(document.querySelector('title')?.text, 300),
    description: clean(meta('meta[property="og:description"]'), 600) ??
        clean(meta('meta[name="twitter:description"]'), 600) ??
        clean(meta('meta[name="description"]'), 600),
    imageUrl: resolve(meta('meta[property="og:image"]')) ??
        resolve(meta('meta[name="twitter:image"]')),
    faviconUrl: resolve(document.querySelector('link[rel="icon"]')?.attributes['href']) ??
        resolve(document.querySelector('link[rel="shortcut icon"]')?.attributes['href']),
  );
}
