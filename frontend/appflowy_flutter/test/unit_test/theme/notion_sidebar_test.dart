import 'package:appflowy/workspace/presentation/widgets/sidebar_resizer.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('sidebar resize follows logical inward drag in both directions', () {
    expect(SidebarResizer.widthDelta(300, 340, isRtl: false), 40);
    expect(SidebarResizer.widthDelta(300, 260, isRtl: true), 40);
    expect(SidebarResizer.widthDelta(300, 260, isRtl: false), -40);
    expect(SidebarResizer.widthDelta(300, 340, isRtl: true), -40);
  });

  test('sidebar resize uses stable origin independent of layout updates', () {
    expect(SidebarResizer.widthDelta(400, 390, isRtl: true), 10);
    expect(SidebarResizer.widthDelta(400, 350, isRtl: true), 50);
    expect(SidebarResizer.widthDelta(400, 400, isRtl: true), 0);
  });
}
