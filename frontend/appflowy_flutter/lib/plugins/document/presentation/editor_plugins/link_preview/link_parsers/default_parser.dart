import 'package:appflowy/plugins/document/presentation/editor_plugins/link_preview/custom_link_parser.dart';
import 'package:appflowy_backend/log.dart';
// ignore: depend_on_referenced_packages
import 'package:html/parser.dart' as html_parser;
import 'package:http/http.dart' as http;
import 'dart:convert';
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
  @override
  Future<LinkInfo?> parse(
    Uri link, {
    Duration timeout = const Duration(seconds: 8),
    Map<String, String>? headers,
  }) async {
    try {
      final http.Response response =
          await http.get(link, headers: headers).timeout(timeout);
      final code = response.statusCode;
      if (code != 200) {
        throw Exception('Http request error: $code');
      }

      final contentType = response.headers['content-type'];
      final charset = contentType?.split('charset=').lastOrNull;
      String body = '';
      if (charset?.toLowerCase() == 'latin-1' ||
          charset?.toLowerCase() == 'iso-8859-1') {
        body = latin1.decode(response.bodyBytes);
      } else {
        body = utf8.decode(response.bodyBytes, allowMalformed: true);
      }

      final document = html_parser.parse(body);

      final siteName = document
          .querySelector('meta[property="og:site_name"]')
          ?.attributes['content'];

      String? title = document
          .querySelector('meta[property="og:title"]')
          ?.attributes['content'];
      title ??= document.querySelector('title')?.text;

      String? description = document
          .querySelector('meta[property="og:description"]')
          ?.attributes['content'];
      description ??= document
          .querySelector('meta[name="description"]')
          ?.attributes['content'];

      String? imageUrl = document
          .querySelector('meta[property="og:image"]')
          ?.attributes['content'];
      if (imageUrl != null) {
        final imageUri = Uri.tryParse(imageUrl);
        imageUrl = imageUri == null ? null :
            parseNotionMediaUrl(link.resolveUri(imageUri).toString())?.toString();
      }

      final favicon =
          'https://www.faviconextractor.com/favicon/${link.host}?larger=true';

      return LinkInfo(
        url: '$link',
        siteName: siteName,
        title: title,
        description: description,
        imageUrl: imageUrl,
        faviconUrl: favicon,
      );
    } catch (e) {
      Log.error('Parse link $link error: $e');
      return null;
    }
  }
}
