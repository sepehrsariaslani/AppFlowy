import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Geometry for a compact slash popup in overlay-local coordinates.
Rect? slashPopupRect(Rect viewport, Rect caret, TextDirection direction) {
  if (viewport.width < 48 || viewport.height < 48 ||
      !viewport.overlaps(caret.inflate(1))) {
    return null;
  }
  final width = math.min(320.0, viewport.width);
  final x = direction == TextDirection.rtl ? caret.right - width : caret.left;
  final below = math.max(0.0, viewport.bottom - caret.bottom - 6);
  final above = math.max(0.0, caret.top - viewport.top - 6);
  final openBelow = below >= math.min(320.0, above);
  final height = math.min(320.0, openBelow ? below : above);
  if (height < 32) return null;
  return Rect.fromLTWH(
    x.clamp(viewport.left, viewport.right - width).toDouble(),
    openBelow ? caret.bottom + 6 : caret.top - 6 - height,
    width,
    height,
  );
}

int slashSelectionIndex(int current, int length, int step) {
  if (length <= 0) return 0;
  return (current.clamp(0, length - 1).toInt() + step) % length;
}

/// The exact inline command span must still exist before it is deleted.
bool isSlashCommandSpan({
  required String text,
  required int start,
  required int end,
  required String query,
  required bool hasSlash,
}) {
  final expected = hasSlash ? '/$query' : query;
  return start >= 0 &&
      end >= start &&
      end <= text.length &&
      text.substring(start, end) == expected;
}
