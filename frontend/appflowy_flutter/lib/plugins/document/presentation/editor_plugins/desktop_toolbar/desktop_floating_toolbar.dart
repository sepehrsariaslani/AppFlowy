import 'package:appflowy/startup/startup.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/material.dart';

import 'toolbar_animation.dart';
import 'toolbar_geometry.dart';

class DesktopFloatingToolbar extends StatefulWidget {
  const DesktopFloatingToolbar({
    super.key,
    required this.editorState,
    required this.child,
    required this.onDismiss,
    this.enableAnimation = true,
    required this.textDirection,
  });

  final EditorState editorState;
  final Widget child;
  final VoidCallback onDismiss;
  final bool enableAnimation;
  final TextDirection textDirection;

  @override
  State<DesktopFloatingToolbar> createState() => _DesktopFloatingToolbarState();
}

class _DesktopFloatingToolbarState extends State<DesktopFloatingToolbar> {
  EditorState get editorState => widget.editorState;

  final toolbarController = getIt<FloatingToolbarController>();

  @override
  void initState() {
    super.initState();
    toolbarController._addCallback(dismiss);
  }

  @override
  void dispose() {
    toolbarController._removeCallback(dismiss);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final selection = editorState.selection;
    final editorBox = editorState.renderBox;
    final overlayBox =
        Overlay.of(context, rootOverlay: true).context.findRenderObject();
    if (selection == null ||
        selection.isCollapsed ||
        editorBox == null ||
        !editorBox.attached ||
        !editorBox.hasSize ||
        overlayBox is! RenderBox ||
        !overlayBox.attached ||
        !overlayBox.hasSize) {
      return const SizedBox.shrink();
    }
    final origin = overlayBox.globalToLocal(editorBox.localToGlobal(Offset.zero));
    final editorRect = origin & editorBox.size;
    final overlayRect = Offset.zero & overlayBox.size;
    final visible = editorRect.intersect(overlayRect);
    if (visible.width <= 16 || visible.height <= 16) {
      return const SizedBox.shrink();
    }
    final viewport = visible.deflate(4);
    final overlayOrigin = overlayBox.localToGlobal(Offset.zero);
    final anchor = visibleToolbarAnchor(
      viewport,
      editorState.selectionRects().map((rect) => rect.shift(-overlayOrigin)),
    );
    if (anchor == null) return const SizedBox.shrink();

    final child = SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: widget.child,
    );
    final reduceMotion =
        MediaQuery.maybeOf(context)?.disableAnimations ?? false;
    return Positioned.fill(
      child: Directionality(
        textDirection: widget.textDirection,
        child: CustomSingleChildLayout(
          delegate: _ToolbarLayout(viewport, anchor, widget.textDirection),
          child: widget.enableAnimation && !reduceMotion
              ? ToolbarAnimationWidget(child: child)
              : child,
        ),
      ),
    );
  }

  void dismiss() => widget.onDismiss();
}

class _ToolbarLayout extends SingleChildLayoutDelegate {
  const _ToolbarLayout(this.viewport, this.anchor, this.direction);

  final Rect viewport;
  final Rect anchor;
  final TextDirection direction;

  @override
  BoxConstraints getConstraintsForChild(BoxConstraints constraints) =>
      BoxConstraints(
        maxWidth: viewport.width,
        maxHeight: viewport.height,
      ).enforce(constraints.loosen());

  @override
  Offset getPositionForChild(Size size, Size childSize) => toolbarOffset(
        viewport: viewport,
        anchor: anchor,
        toolbar: childSize,
        direction: direction,
      );

  @override
  bool shouldRelayout(covariant _ToolbarLayout oldDelegate) =>
      viewport != oldDelegate.viewport ||
      anchor != oldDelegate.anchor ||
      direction != oldDelegate.direction;
}

class FloatingToolbarController {
  final Set<VoidCallback> _dismissCallbacks = {};
  final Set<VoidCallback> _displayListeners = {};

  void _addCallback(VoidCallback callback) {
    _dismissCallbacks.add(callback);
    for (final listener in Set.of(_displayListeners)) {
      listener.call();
    }
  }

  void _removeCallback(VoidCallback callback) =>
      _dismissCallbacks.remove(callback);

  bool get isToolbarShowing => _dismissCallbacks.isNotEmpty;

  void addDisplayListener(VoidCallback listener) =>
      _displayListeners.add(listener);

  void removeDisplayListener(VoidCallback listener) =>
      _displayListeners.remove(listener);

  void hideToolbar() {
    if (_dismissCallbacks.isEmpty) return;
    for (final callback in Set.of(_dismissCallbacks)) {
      callback.call();
    }
  }
}
