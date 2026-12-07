import 'package:appflowy/plugins/document/presentation/editor_plugins/image/common.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/parsers/custom_image_node_parser.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('gallery caption round trips through image metadata', () {
    final image = ImageBlockData(url: 'https://example.com/a.jpg',
      type: CustomImageType.external, caption: 'توضیح تصویر',);
    expect(ImageBlockData.fromJson(image.toJson()).caption, image.caption);
    expect(ImageBlockData.fromJson({'url': 'a', 'type': 0}).caption, '');
  });
  test('markdown image preserves caption and escapes delimiters', () {
    expect(notionMarkdownImage('a (b).jpg', 'توضیح [۱]'),
      r'![توضیح \[۱\]](a%20%28b%29.jpg)',);
  });
}
