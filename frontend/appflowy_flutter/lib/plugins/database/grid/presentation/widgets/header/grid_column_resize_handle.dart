import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Physical pointer movement is translated into a logical column width change.
/// Pin the direction for the entire gesture, even if an ancestor relayouts.
class GridColumnResizeHandle extends StatefulWidget {
  const GridColumnResizeHandle({
    super.key,
    required this.enabled,
    required this.scope,
    required this.onStart,
    required this.onOffset,
    required this.onCommit,
    required this.onCancel,
    required this.child,
  });

  final bool enabled;
  final Object scope;
  final VoidCallback onStart;
  final ValueChanged<double> onOffset;
  final VoidCallback onCommit;
  final VoidCallback onCancel;
  final Widget child;

  @override
  State<GridColumnResizeHandle> createState() => _GridColumnResizeHandleState();
}

class _GridColumnResizeHandleState extends State<GridColumnResizeHandle>
    with WidgetsBindingObserver {
  final _focusNode = FocusNode(skipTraversal: true);
  double? _direction;
  double _offset = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didUpdateWidget(covariant GridColumnResizeHandle oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!widget.enabled || oldWidget.scope != widget.scope) _finish(false);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) _finish(false);
  }

  void _finish(bool commit) {
    if (_direction == null) return;
    _direction = null;
    if (commit && widget.enabled) {
      widget.onCommit();
    } else {
      widget.onCancel();
    }
    _focusNode.unfocus();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _focusNode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Focus(
      focusNode: _focusNode,
      canRequestFocus: widget.enabled,
      onFocusChange: (focused) {
        if (!focused) _finish(false);
      },
      onKeyEvent: (_, event) {
        if (_direction != null &&
            event is KeyDownEvent &&
            event.logicalKey == LogicalKeyboardKey.escape) {
          _finish(false);
          return KeyEventResult.handled;
        }
        return KeyEventResult.ignored;
      },
      child: Listener(
        // Flutter's drag recognizer can report end rather than cancel after
        // winning the gesture arena. Cancel before the recognizer sees it.
        onPointerCancel: (_) => _finish(false),
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          dragStartBehavior: DragStartBehavior.down,
          excludeFromSemantics: true,
          onHorizontalDragStart: !widget.enabled
              ? null
              : (_) {
                  _direction = Directionality.of(context) == TextDirection.rtl
                      ? -1.0
                      : 1.0;
                  _offset = 0;
                  _focusNode.requestFocus();
                  widget.onStart();
                },
          onHorizontalDragUpdate: !widget.enabled
              ? null
              : (event) {
                  final direction = _direction;
                  if (direction == null) return;
                  _offset += (event.primaryDelta ?? 0.0) * direction;
                  widget.onOffset(_offset);
                },
          onHorizontalDragEnd: !widget.enabled ? null : (_) => _finish(true),
          onHorizontalDragCancel: !widget.enabled ? null : () => _finish(false),
          child: widget.child,
        ),
      ),
    );
  }
}
