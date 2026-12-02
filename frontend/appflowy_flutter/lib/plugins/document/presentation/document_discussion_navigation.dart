import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/material.dart';

enum DiscussionBlockRevealResult { revealed, hidden, unavailable }

/// Find a unique stable ID in this editor's current document, never a saved
/// path. Duplicate IDs or an excessively large/invalid tree fail closed.
Node? findDiscussionBlock(Document document, String id) {
  if (id.isEmpty || id == document.root.id) return null;
  final pending = <Node>[...document.root.children];
  final seen = <Node>{};
  Node? match;
  while (pending.isNotEmpty) {
    final node = pending.removeLast();
    if (!seen.add(node) || seen.length > 100000) return null;
    if (node.id == id) {
      if (match != null) return null;
      match = node;
    }
    pending.addAll(node.children);
  }
  return match;
}

/// Revealing a comment must not write toggle state or alter document content.
bool discussionBlockIsHidden(Document document, Node node) {
  final path = node.path;
  for (var depth = 1; depth < path.length; depth++) {
    final ancestor = document.nodeAtPath(path.sublist(0, depth));
    if (ancestor == null ||
        (ancestor.type == ToggleListBlockKeys.type &&
            ancestor.attributes[ToggleListBlockKeys.collapsed] == true)) {
      return true;
    }
  }
  return false;
}

/// The viewport is registered by the real editor page. No global document-ID
/// routing, live data loading, selection changes, or fallback to another tab.
class DiscussionBlockViewport {
  DiscussionBlockViewport({
    required this.editor,
    required this.controller,
    required this.hasHeader,
    required this.isMounted,
  });

  final EditorState editor;
  final EditorScrollController controller;
  final bool Function() hasHeader;
  final bool Function() isMounted;

  static final _viewports = Expando<Set<DiscussionBlockViewport>>();

  void register() {
    (_viewports[editor] ??= <DiscussionBlockViewport>{}).add(this);
  }

  void unregister() {
    final registered = _viewports[editor];
    registered?.remove(this);
    if (registered?.isEmpty == true) _viewports[editor] = null;
  }

  static Future<DiscussionBlockRevealResult> reveal(
    EditorState editor,
    String id, {
    required bool Function() isCurrent,
  }) async {
    final candidates = _viewports[editor]?.where((v) => v.isMounted()).toList();
    if (candidates == null || candidates.length != 1) {
      return DiscussionBlockRevealResult.unavailable;
    }
    return candidates.single._reveal(id, isCurrent);
  }

  Future<DiscussionBlockRevealResult> _reveal(
    String id,
    bool Function() isCurrent,
  ) async {
    bool active() => isMounted() && !editor.isDisposed && isCurrent() &&
        (_viewports[editor]?.contains(this) ?? false);
    if (!active()) return DiscussionBlockRevealResult.unavailable;
    final node = findDiscussionBlock(editor.document, id);
    if (node == null || node.path.isEmpty) {
      return DiscussionBlockRevealResult.unavailable;
    }
    if (discussionBlockIsHidden(editor.document, node)) {
      return DiscussionBlockRevealResult.hidden;
    }
    final path = List<int>.of(node.path);

    bool targetIsCurrent() => active() &&
        identical(editor.getNodeAtPath(path), node) &&
        !discussionBlockIsHidden(editor.document, node);

    // Non-shrink-wrap documents virtualize their top-level items. Materialize
    // the correct row (accounting for the optional document header) first.
    if (node.key.currentContext == null) {
      if (controller.shrinkWrap ||
          !controller.itemScrollController.isAttached || !targetIsCurrent()) {
        return DiscussionBlockRevealResult.unavailable;
      }
      await controller.itemScrollController.scrollTo(
        index: path.first + (hasHeader() ? 1 : 0),
        alignment: 0.5,
        duration: const Duration(milliseconds: 220),
        curve: Curves.easeOut,
      );
      await WidgetsBinding.instance.endOfFrame;
    }

    if (!targetIsCurrent()) return DiscussionBlockRevealResult.unavailable;
    final target = node.key.currentContext;
    if (target == null || !target.mounted ||
        target.findRenderObject()?.attached != true) {
      return DiscussionBlockRevealResult.unavailable;
    }
    await Scrollable.ensureVisible(
      target,
      alignment: 0.5,
      duration: const Duration(milliseconds: 160),
      curve: Curves.easeOut,
    );
    return targetIsCurrent() && target.mounted
        ? DiscussionBlockRevealResult.revealed
        : DiscussionBlockRevealResult.unavailable;
  }
}
