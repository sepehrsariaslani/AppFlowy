import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Vertical page-row navigation stays inside the desktop sidebar. Nested
/// icon buttons and rows belonging to popovers are not part of this sequence.
class PageTreeNavigation {
  static const scopeLabel = 'Sidebar page tree';
  static const rowLabel = 'Sidebar page';

  static int nextIndex(int index, int count, LogicalKeyboardKey key) {
    if (count == 0 || index < 0) return -1;
    if (key == LogicalKeyboardKey.home) return 0;
    if (key == LogicalKeyboardKey.end) return count - 1;
    if (key == LogicalKeyboardKey.arrowUp) return index > 0 ? index - 1 : 0;
    if (key == LogicalKeyboardKey.arrowDown) {
      return index < count - 1 ? index + 1 : count - 1;
    }
    return -1;
  }

  static bool move(FocusNode current, LogicalKeyboardKey key) {
    FocusScopeNode? scope;
    for (final ancestor in current.ancestors) {
      if (ancestor is FocusScopeNode && ancestor.debugLabel == scopeLabel) {
        scope = ancestor;
        break;
      }
    }
    if (scope == null) return false;
    final rows = <(FocusNode, double)>[];
    for (final node in scope.traversalDescendants) {
      if (node.debugLabel != rowLabel || !node.canRequestFocus) continue;
      final context = node.context;
      if (context == null || !context.mounted) continue;
      final box = context.findRenderObject();
      if (box is RenderBox && box.attached && box.hasSize) {
        rows.add((node, box.localToGlobal(Offset.zero).dy));
      }
    }
    rows.sort((a, b) => a.$2.compareTo(b.$2));
    final index = rows.indexWhere((row) => identical(row.$1, current));
    final next = nextIndex(index, rows.length, key);
    if (next < 0) return false;
    final node = rows[next].$1;
    node.requestFocus();
    final context = node.context;
    if (context != null && context.mounted) {
      Scrollable.ensureVisible(context,
        duration: Duration.zero,
        alignmentPolicy: key == LogicalKeyboardKey.arrowUp ||
                key == LogicalKeyboardKey.home
            ? ScrollPositionAlignmentPolicy.keepVisibleAtStart
            : ScrollPositionAlignmentPolicy.keepVisibleAtEnd,
      );
    }
    return true;
  }
}
