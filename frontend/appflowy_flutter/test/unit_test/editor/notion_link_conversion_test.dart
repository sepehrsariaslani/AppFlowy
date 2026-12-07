import 'package:appflowy/plugins/document/presentation/editor_plugins/link_preview/shared.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('selected substring within a link retains the link destination', () {
    final delta = Delta()..insert('عنوان فارسی', attributes: {
      AppFlowyRichTextKeys.href: 'https://example.com/a',
    },);
    expect(selectedExternalLink(delta, 2, 5), 'https://example.com/a');
  });

  test('selection across formatting runs with the same link is supported', () {
    final delta = Delta()
      ..insert('ab', attributes: {AppFlowyRichTextKeys.href: 'https://example.com'})
      ..insert('cd', attributes: {
        AppFlowyRichTextKeys.href: 'https://example.com',
        'bold': true,
      },);
    expect(selectedExternalLink(delta, 1, 3), 'https://example.com');
  });

  test('mixed or unlinked selection cannot become a single mention', () {
    final delta = Delta()
      ..insert('a', attributes: {AppFlowyRichTextKeys.href: 'https://example.com'})
      ..insert('b')
      ..insert('c', attributes: {AppFlowyRichTextKeys.href: 'https://example.org'});
    expect(selectedExternalLink(delta, 0, 3), isNull);
    expect(selectedExternalLink(delta, -1, 1), isNull);
    expect(selectedExternalLink(delta, 1, 4), isNull);
  });
}
