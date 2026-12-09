import 'package:appflowy/plugins/document/presentation/editor_plugins/slash_menu/notion_slash_menu_logic.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('slash popup is constrained to viewport in RTL', () {
    const viewport = Rect.fromLTWH(200, 80, 240, 450);
    final rect = slashPopupRect(
      viewport,
      const Rect.fromLTWH(420, 120, 1, 18),
      TextDirection.rtl,
    )!;
    expect(rect.left, 200);
    expect(rect.right, 440);
    expect(rect.top, 144);
    expect(rect.bottom, lessThanOrEqualTo(viewport.bottom));
  });

  test('popup flips above at the bottom of the editor', () {
    final rect = slashPopupRect(
      const Rect.fromLTWH(0, 0, 600, 500),
      const Rect.fromLTWH(300, 460, 1, 20),
      TextDirection.ltr,
    )!;
    expect(rect.bottom, 454);
    expect(rect.right, 600);
  });

  test('empty navigation is safe and wraps at both ends', () {
    expect(slashSelectionIndex(3, 0, -1), 0);
    expect(slashSelectionIndex(0, 4, -1), 3);
    expect(slashSelectionIndex(3, 4, 1), 0);
  });

  test('only the exact command span can be removed', () {
    expect(isSlashCommandSpan(
      text: 'قبل /جدول بعد', start: 4, end: 9,
      query: 'جدول', hasSlash: true,
    ), isTrue,
    );
    expect(isSlashCommandSpan(
      text: 'قبل xجدول بعد', start: 4, end: 9,
      query: 'جدول', hasSlash: true,
    ), isFalse,
    );
    expect(isSlashCommandSpan(
      text: 'قبل', start: -1, end: 3,
      query: 'قبل', hasSlash: true,
    ), isFalse,
    );
  });
}
