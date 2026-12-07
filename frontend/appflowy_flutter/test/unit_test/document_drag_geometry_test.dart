import 'package:appflowy/plugins/document/presentation/editor_plugins/actions/drag_to_reorder/util.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('drop classification is independent of page offset', () {
    const rect = Rect.fromLTWH(0, 0, 400, 60);
    const shifted = Rect.fromLTWH(600, 80, 400, 60);
    for (final point in [const Offset(5, 30), const Offset(395, 30),
      const Offset(200, 30), const Offset(200, 2), const Offset(200, 58),]) {
      expect(classifyBlockDrop(rect, point, canNest: true),
        classifyBlockDrop(shifted, point + const Offset(600, 80), canNest: true),);
    }
  });

  test('edges, nesting, narrow blocks and invalid offsets are distinct', () {
    const rect = Rect.fromLTWH(100, 100, 400, 60);
    expect(classifyBlockDrop(rect, const Offset(102, 130), canNest: true),
      (VerticalPosition.middle, HorizontalPosition.left),);
    expect(classifyBlockDrop(rect, const Offset(498, 130), canNest: true),
      (VerticalPosition.middle, HorizontalPosition.right),);
    expect(classifyBlockDrop(rect, const Offset(300, 130), canNest: true),
      (VerticalPosition.middle, HorizontalPosition.center),);
    expect(classifyBlockDrop(rect, const Offset(300, 102), canNest: true),
      (VerticalPosition.top, HorizontalPosition.left),);
    expect(classifyBlockDrop(rect, const Offset(300, 158), canNest: true),
      (VerticalPosition.bottom, HorizontalPosition.left),);
    expect(classifyBlockDrop(const Rect.fromLTWH(0, 0, 40, 60),
      const Offset(20, 30), canNest: true,),
      (VerticalPosition.bottom, HorizontalPosition.left),);
    expect(classifyBlockDrop(rect, Offset.zero, canNest: true), isNull);
  });
}
