import 'package:appflowy/plugins/document/presentation/document_discussion_navigation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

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

/// A paint-only, two-second outline. It follows actual layout rather than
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

    final outline = RRect.fromRectAndRadius(rect.deflate(1), const Radius.circular(4));
    if (outline.width <= 0 || outline.height <= 0) return;
    canvas.save();
    canvas.clipRect(Offset.zero & size);
    canvas.drawRRect(outline, Paint()..color = color.withValues(alpha: 0.08));
    canvas.drawRRect(outline, Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2);
    canvas.restore();
  }

  @override
  bool? hitTest(Offset position) => false;

  @override
  bool shouldRepaint(covariant _DiscussionOutlinePainter oldDelegate) =>
      !identical(oldDelegate.viewport, viewport) ||
      oldDelegate.color != color || oldDelegate.visible != visible;
}
