import 'package:appflowy/plugins/document/presentation/editor_plugins/link_preview/notion_media_url.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('preserves port query and fragment of web media URLs', () {
    const source = 'https://example.com:8443/?q=1#video';
    expect(parseNotionMediaUrl('  $source  ').toString(), source);
    expect(parseNotionMediaUrl('https://example.com/image?id=2'), isNotNull);
  });
  test('rejects unsupported schemes and missing hosts', () {
    for (final value in ['', 'file:///tmp/a', 'javascript:alert(1)',
      'https://', 'https://user:pass@example.com', 'https://example.com/a b',]) {
      expect(parseNotionMediaUrl(value), isNull, reason: value);
    }
  });
  test('only adds scheme for explicit preview fallback', () {
    expect(parseNotionMediaUrl('example.com'), isNull);
    expect(parseNotionMediaUrl('example.com', allowMissingScheme: true)?.scheme, 'https');
    expect(parseNotionMediaUrl('/relative', allowMissingScheme: true), isNull);
  });
}
