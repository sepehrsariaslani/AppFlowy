import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/cloud_block_link.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('accepts the configured self-hosted web origin and path', () {
    final link = parseCloudBlockLink(
      'https://notes.example.com:8443/base/app/workspace/page?blockId=block',
      'https://notes.example.com:8443/base',
    );
    expect(link?.workspaceId, 'workspace');
    expect(link?.pageId, 'page');
    expect(link?.blockId, 'block');
    expect(
        parseCloudBlockLink('https://appflowy.com/app/w/p', 'appflowy.com')
            ?.pageId,
        'p');
  });

  test('rejects other origins and unsupported or malformed links', () {
    const base = 'https://notes.example.com:8443/base';
    for (final url in [
      'https://evil.example.com:8443/base/app/w/p',
      'http://notes.example.com:8443/base/app/w/p',
      'https://notes.example.com/base/app/w/p',
      'https://notes.example.com:8443/base/app/w/p/extra',
      'https://notes.example.com:8443/base/app/w/p?blockId=a&blockId=b',
      'https://notes.example.com:8443/base/app/w/p?other=x',
      'https://notes.example.com:8443/base/app/w/%FF',
      'https://notes.example.com:8443/base/app/w/p#fragment',
    ]) {
      expect(parseCloudBlockLink(url, base), isNull, reason: url);
    }
  });
}
