import 'package:appflowy/plugins/document/presentation/editor_plugins/desktop_toolbar/toolbar_geometry.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const viewport = Rect.fromLTWH(200, 80, 600, 400);
  const anchor = Rect.fromLTWH(400, 200, 120, 20);

  test('anchors to the leading edge for LTR and RTL', () {
    Offset position(TextDirection direction) => toolbarOffset(
          viewport: viewport,
          anchor: anchor,
          toolbar: const Size(200, 36),
          direction: direction,
        );
    expect(position(TextDirection.ltr), const Offset(400, 156));
    expect(position(TextDirection.rtl), const Offset(320, 156));
  });

  test('flips below when the selection is near the top', () {
    expect(
      toolbarOffset(
        viewport: viewport,
        anchor: const Rect.fromLTWH(210, 84, 20, 20),
        toolbar: const Size(300, 36),
        direction: TextDirection.ltr,
      ),
      const Offset(210, 112),
    );
  });

  test('clamps a wide toolbar inside a narrow editor', () {
    expect(
      toolbarOffset(
        viewport: viewport,
        anchor: const Rect.fromLTWH(780, 300, 16, 20),
        toolbar: const Size(600, 36),
        direction: TextDirection.ltr,
      ).dx,
      viewport.left,
    );
  });

  test('ignores offscreen lines and intersects partially visible lines', () {
    expect(
      visibleToolbarAnchor(viewport, [
        const Rect.fromLTWH(200, 20, 40, 20),
        const Rect.fromLTWH(180, 75, 40, 20),
        anchor,
      ]),
      const Rect.fromLTRB(200, 80, 220, 95),
    );
    expect(visibleToolbarAnchor(viewport, [Rect.zero]), isNull);
  });
}
