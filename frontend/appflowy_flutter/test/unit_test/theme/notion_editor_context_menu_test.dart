import 'package:appflowy/plugins/document/presentation/editor_plugins/context_menu/notion_editor_context_menu.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('desktop editor menu anchors to logical direction', () {
    const viewport = Size(800, 600);
    const menu = Size(240, 150);
    const ltr = NotionContextMenuLayout(
      anchor: Offset(400, 200),
      direction: TextDirection.ltr,
    );
    const rtl = NotionContextMenuLayout(
      anchor: Offset(400, 200),
      direction: TextDirection.rtl,
    );
    expect(ltr.getPositionForChild(viewport, menu), const Offset(404, 204));
    expect(rtl.getPositionForChild(viewport, menu), const Offset(156, 204));
  });

  test('editor menu flips above and clamps to viewport edges', () {
    const layout = NotionContextMenuLayout(
      anchor: Offset(790, 590),
      direction: TextDirection.ltr,
    );
    expect(
      layout.getPositionForChild(const Size(800, 600), const Size(240, 150)),
      const Offset(552, 436),
    );
    const narrow = BoxConstraints.tightFor(width: 180, height: 100);
    final constraints = layout.getConstraintsForChild(narrow);
    expect(constraints.maxWidth, 164);
    expect(constraints.maxHeight, 84);
  });
}
