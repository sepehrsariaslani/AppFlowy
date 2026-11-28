import 'package:appflowy/plugins/document/presentation/editor_plugins/image/notion_image_layout.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('image width respects narrow columns and invalid sizes', () {
    expect(clampNotionImageWidth(600, 240), 240);
    expect(clampNotionImageWidth(-10, 240), 30);
    expect(clampNotionImageWidth(80, 12), 12);
    expect(clampNotionImageWidth(double.nan, 200), 200);
    expect(clampNotionImageWidth(100, 0), 0);
  });

  test('gallery index remains valid after removal or replacement', () {
    expect(clampNotionImageIndex(3, 2), 1);
    expect(clampNotionImageIndex(-1, 5), 0);
    expect(clampNotionImageIndex(2, 0), 0);
  });
}
