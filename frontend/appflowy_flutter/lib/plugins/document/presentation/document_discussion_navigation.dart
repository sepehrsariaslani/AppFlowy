import 'dart:async';
import 'dart:collection';

import 'package:appflowy/plugins/document/application/discussion_text_anchor.dart';

import 'package:appflowy/plugins/document/presentation/editor_plugins/toggle/toggle_block_component.dart' as app_toggle;

import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/material.dart';

enum DiscussionBlockRevealResult { revealed, hidden, unavailable }

/// Find a unique stable ID in this editor's current document, never a saved
/// path. Duplicate IDs or an excessively large/invalid tree fail closed.
Node? findDiscussionBlock(Document document, String id) {
  if (id.isEmpty || id == document.root.id) return null;
  final pending = <Node>[...document.root.children];
  final seen = HashSet<Node>.identity();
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
        (ancestor.type == app_toggle.ToggleListBlockKeys.type &&
            ancestor.attributes[app_toggle.ToggleListBlockKeys.collapsed] == true)) {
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
    required this.isVisible,
  });

  final EditorState editor;
  final EditorScrollController controller;
  final bool Function() hasHeader;
  final bool Function() isMounted;
  final bool Function() isVisible;
  final highlight = ValueNotifier<DiscussionBlockHighlightTarget?>(null);
  Timer? _highlightExpiry;

  static final _viewports = Expando<Set<DiscussionBlockViewport>>();

  void register() {
    (_viewports[editor] ??= <DiscussionBlockViewport>{}).add(this);
  }

  void unregister() {
    _highlightExpiry?.cancel();
    highlight.value = null;
    final registered = _viewports[editor];
    registered?.remove(this);
    if (registered?.isEmpty == true) _viewports[editor] = null;
  }

  void dispose() {
    unregister();
    highlight.dispose();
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

  /// Run only after the dialog's exit transition. Focus restoration can
  /// scroll the editor back to the old selection; reveal the target again.
  /// Authorization is checked both before and after the asynchronous scroll.
  static Future<void> revealAndHighlight(
    EditorState editor,
    String id, {
    required bool Function() isCurrent,
    required Future<bool> Function() confirmAccess,
    DiscussionTextAnchor? textAnchor,
  }) async {
    final candidates = _viewports[editor]?.where((v) => v.isMounted()).toList();
    if (candidates == null || candidates.length != 1) return;
    final viewport = candidates.single;
    bool active() => !editor.isDisposed && isCurrent() &&
        viewport.isMounted() && viewport.isVisible() &&
        (_viewports[editor]?.contains(viewport) ?? false);
    if (!active() || !await confirmAccess() || !active()) return;

    final result = await viewport._reveal(id, active);
    if (result != DiscussionBlockRevealResult.revealed ||
        !active() || !await confirmAccess() || !active()) {
      return;
    }

    final node = findDiscussionBlock(editor.document, id);
    if (node == null || node.path.isEmpty ||
        discussionBlockIsHidden(editor.document, node) ||
        node.key.currentContext == null ||
        (textAnchor != null && !textAnchor.matches(node.type, discussionPlainText(node.delta?.toJson())))) {
      return;
    }

    viewport._highlightExpiry?.cancel();
    viewport.highlight.value = DiscussionBlockHighlightTarget(
      node: node,
      editor: editor,
      isCurrent: isCurrent,
      textAnchor: textAnchor,
    );
    viewport._highlightExpiry = Timer(const Duration(seconds: 2), () {
      viewport.highlight.value = null;
    });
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

/// Ephemeral viewport state, never serialized into the document or selection.
class DiscussionBlockHighlightTarget {
  DiscussionBlockHighlightTarget({
    required this.node,
    required this.editor,
    required this.isCurrent,
    this.textAnchor,
  }) : path = List<int>.unmodifiable(node.path);

  final Node node;
  final EditorState editor;
  final bool Function() isCurrent;
  final List<int> path;
  final DiscussionTextAnchor? textAnchor;

  /// Rechecked on every paint; text changes immediately invalidate the range.
  Selection? get textSelection {
    final anchor = textAnchor;
    if (anchor == null || !isValid ||
        !anchor.matches(node.type, discussionPlainText(node.delta?.toJson()))) {
      return null;
    }
    return Selection(
      start: Position(path: path, offset: anchor.start),
      end: Position(path: path, offset: anchor.end),
    );
  }

  bool get isValid => !editor.isDisposed && isCurrent() &&
      identical(editor.getNodeAtPath(path), node) &&
      !discussionBlockIsHidden(editor.document, node);
}
