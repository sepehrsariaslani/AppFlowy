import 'package:appflowy/plugins/document/presentation/editor_plugins/image/notion_image_crop.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('crop uses integral source pixels and preserves full range', () {
    expect(notionCropRect(800, 600, const RangeValues(0, 1), const RangeValues(0, 1)),
      const Rect.fromLTWH(0, 0, 800, 600),);
    expect(notionCropRect(800, 600, const RangeValues(.25, .75), const RangeValues(.1, .9)),
      const Rect.fromLTWH(200, 60, 400, 480),);
  });
  test('crop is at least one pixel and stays inside source', () {
    expect(notionCropRect(2, 2, const RangeValues(.99, 1), const RangeValues(.99, 1)),
      const Rect.fromLTWH(1, 1, 1, 1),);
  });
}
