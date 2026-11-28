import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Both rectangles are expressed in the same coordinate system as the overlay.
Rect? visibleToolbarAnchor(Rect viewport, Iterable<Rect> selection) {
  if (viewport.isEmpty) return null;
  Rect? first;
  for (final rect in selection) {
    if (!rect.overlaps(viewport)) continue;
    final visible = rect.intersect(viewport);
    if (first == null || visible.top < first.top) first = visible;
  }
  return first;
}

/// Positions the measured toolbar, preferring above the selection and
/// respecting the reading direction and visible editor boundaries.
Offset toolbarOffset({
  required Rect viewport,
  required Rect anchor,
  required Size toolbar,
  required TextDirection direction,
  double gap = 8,
}) {
  final maxX = math.max(viewport.left, viewport.right - toolbar.width);
  final preferredX = direction == TextDirection.rtl
      ? anchor.right - toolbar.width
      : anchor.left;
  final above = anchor.top - gap - toolbar.height;
  final below = anchor.bottom + gap;
  final maxY = math.max(viewport.top, viewport.bottom - toolbar.height);
  final preferAbove = above >= viewport.top ||
      (below > maxY &&
          anchor.top - viewport.top >= viewport.bottom - anchor.bottom);
  return Offset(
    preferredX.clamp(viewport.left, maxX).toDouble(),
    (preferAbove ? above : below).clamp(viewport.top, maxY).toDouble(),
  );
}
