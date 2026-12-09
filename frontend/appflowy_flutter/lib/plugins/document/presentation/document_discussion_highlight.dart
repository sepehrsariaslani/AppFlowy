import 'package:appflowy/plugins/document/presentation/document_discussion_navigation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:appflowy_editor/appflowy_editor.dart';

/// Return only geometry belonging to this viewport. Detached, off-screen or
/// unrelated render objects must not produce an outline in another editor.
Rect? discussionHighlightRect(RenderBox target, RenderBox viewport) {
  if (!target.attached || !viewport.attached ||
      !target.hasSize || !viewport.hasSize || identical(target, viewport)) {
    return null;
  }
  RenderObject? ancestor = target.parent;
  while (ancestor != null && !identical(ancestor, viewport)) {
    ancestor = ancestor.parent;
  }
  if (ancestor == null) return null;
  final rect = MatrixUtils.transformRect(
    target.getTransformTo(viewport), Offset.zero & target.size,
  );
  if (!rect.isFinite || rect.isEmpty) return null;
  final bounds = Offset.zero & viewport.size;
  if (!rect.overlaps(bounds)) return null;
  return rect;
}

/// Map selection boxes from the actual text block into its own viewport.
/// Reject unrelated render trees and invalid geometry; clip to the block and
/// viewport so text marks cannot bleed over neighbouring blocks.
List<Rect> discussionTextHighlightRects(
  RenderBox target,
  RenderBox viewport,
  Iterable<Rect> localRects,
) {
  final block = discussionHighlightRect(target, viewport);
  if (block == null) return const [];
  final bounds = block.intersect(Offset.zero & viewport.size);
  final transform = target.getTransformTo(viewport);
  final result = <Rect>[];
  for (final local in localRects) {
    if (!local.isFinite || local.isEmpty) continue;
    final rect = MatrixUtils.transformRect(transform, local);
    if (!rect.isFinite || !rect.overlaps(bounds)) continue;
    final clipped = rect.intersect(bounds);
    if (!clipped.isEmpty) result.add(clipped);
  }
  return result;
}

/// A paint-only, two-second outline or text-range mark. It follows actual layout rather than
/// storing document decoration, moving the caret, or intercepting gestures.
class DiscussionBlockHighlight extends StatefulWidget {
  const DiscussionBlockHighlight({
    super.key,
    required this.viewport,
    required this.child,
  });

  final DiscussionBlockViewport viewport;
  final Widget child;

  @override
  State<DiscussionBlockHighlight> createState() =>
      _DiscussionBlockHighlightState();
}

class _DiscussionBlockHighlightState extends State<DiscussionBlockHighlight>
    with SingleTickerProviderStateMixin {
  final _paintKey = GlobalKey();
  late final AnimationController _repaint;

  @override
  void initState() {
    super.initState();
    _repaint = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 2),
      animationBehavior: AnimationBehavior.preserve,
    );
    widget.viewport.highlight.addListener(_onHighlight);
    _onHighlight();
  }

  @override
  void didUpdateWidget(covariant DiscussionBlockHighlight oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!identical(oldWidget.viewport, widget.viewport)) {
      oldWidget.viewport.highlight.removeListener(_onHighlight);
      widget.viewport.highlight.addListener(_onHighlight);
      _onHighlight();
    }
  }

  void _onHighlight() {
    if (widget.viewport.highlight.value == null) {
      _repaint.reset();
    } else {
      _repaint.forward(from: 0);
    }
  }

  @override
  void dispose() {
    widget.viewport.highlight.removeListener(_onHighlight);
    _repaint.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => CustomPaint(
    key: _paintKey,
    foregroundPainter: _DiscussionOutlinePainter(
      viewport: widget.viewport,
      viewportKey: _paintKey,
      color: Theme.of(context).colorScheme.primary,
      repaint: _repaint,
      visible: TickerMode.of(context),
    ),
    child: widget.child,
  );
}

class _DiscussionOutlinePainter extends CustomPainter {
  _DiscussionOutlinePainter({
    required this.viewport,
    required this.viewportKey,
    required this.color,
    required this.visible,
    required Listenable repaint,
  }) : super(repaint: repaint);

  final DiscussionBlockViewport viewport;
  final GlobalKey viewportKey;
  final Color color;
  final bool visible;

  @override
  void paint(Canvas canvas, Size size) {
    final request = viewport.highlight.value;
    if (!visible || request == null || !request.isValid) return;
    final context = request.node.key.currentContext;
    if (context == null || !context.mounted) return;
    final RenderObject? object;
    final RenderObject? viewportObject;
    try {
      object = context.findRenderObject();
      viewportObject = viewportKey.currentContext?.findRenderObject();
    } catch (_) {
      // The node can be deactivated during a virtualized layout update.
      return;
    }
    if (object is! RenderBox || viewportObject is! RenderBox) return;
    final rect = discussionHighlightRect(object, viewportObject);
    if (rect == null) return;

    if (request.textAnchor != null) {
      // Use the same coordinates as the editor's native selection renderer,
      // but never assign editor.selection, focus, or modify document data.
      try {
        final selection = request.textSelection;
        final selectable = request.node.selectable;
        final renderBox = request.node.renderBox;
        if (selection == null || selectable == null || renderBox == null) return;
        final boxes = discussionTextHighlightRects(
          renderBox, viewportObject,
          selectable.getRectsInSelection(selection, shiftWithBaseOffset: true),
        );
        canvas.save();
        canvas.clipRect(Offset.zero & size);
        for (final box in boxes) {
          canvas.drawRect(box, Paint()..color = color.withValues(alpha: 0.20));
          canvas.drawLine(box.bottomLeft, box.bottomRight, Paint()
            ..color = color
            ..strokeWidth = 2,);
        }
        canvas.restore();
      } catch (_) {
        // A virtualized or replaced rich-text widget may lack current layout.
        // Never substitute a different range or an approximate position.
      }
      return;
    }

    final outline = RRect.fromRectAndRadius(rect.deflate(1), const Radius.circular(4));
    if (outline.width <= 0 || outline.height <= 0) return;
    canvas.save();
    canvas.clipRect(Offset.zero & size);
    canvas.drawRRect(outline, Paint()..color = color.withValues(alpha: 0.08));
    canvas.drawRRect(outline, Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2,);
    canvas.restore();
  }

  @override
  bool? hitTest(Offset position) => false;

  @override
  bool shouldRepaint(covariant _DiscussionOutlinePainter oldDelegate) =>
      !identical(oldDelegate.viewport, viewport) ||
      oldDelegate.color != color || oldDelegate.visible != visible;
}
