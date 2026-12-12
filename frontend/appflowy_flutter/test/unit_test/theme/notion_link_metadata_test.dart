import 'package:appflowy/plugins/document/presentation/editor_plugins/link_preview/link_parsers/default_parser.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  final uri = Uri.parse('https://example.com/docs/page');

  test('reads fallback metadata and resolves relative media', () {
    final info = parseLinkMetadata(
      '<title>  عنوان صفحه  </title><meta name="description" content=" توضیح ">'
      '<meta property="og:image" content="../cover.png"><link rel="icon" href="/icon.png">',
      uri,
    );
    expect(info.title, 'عنوان صفحه');
    expect(info.description, 'توضیح');
    expect(info.imageUrl, 'https://example.com/cover.png');
    expect(info.faviconUrl, 'https://example.com/icon.png');
  });

  test('rejects unsafe resource schemes and falls back from blank metadata', () {
    final info = parseLinkMetadata(
      '<meta property="og:title" content=" "><title>Fallback</title>'
      '<meta property="og:image" content="javascript:alert(1)">',
      uri,
    );
    expect(info.title, 'Fallback');
    expect(info.imageUrl, isNull);
    expect(info.faviconUrl, isNull);
  });

  test('reads HTML using the injected client', () async {
    final client = MockClient((request) async =>
        http.Response('<title>Preview</title>', 200, headers: {'content-type': 'text/html'}),
    );
    addTearDown(client.close);
    expect((await DefaultParser(client: client).parse(uri))?.title, 'Preview');
  });

  test('rejects binary and oversized responses', () async {
    final binary = MockClient((_) async =>
        http.Response('binary', 200, headers: {'content-type': 'application/pdf'}),
    );
    final large = MockClient((_) async =>
        http.Response('x' * (DefaultParser.maxPreviewBytes + 1), 200,
          headers: {'content-type': 'text/html'},
        ),
    );
    addTearDown(binary.close);
    addTearDown(large.close);
    expect(await DefaultParser(client: binary).parse(uri), isNull);
    expect(await DefaultParser(client: large).parse(uri), isNull);
  });
}
