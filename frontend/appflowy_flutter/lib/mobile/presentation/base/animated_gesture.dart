import 'package:appflowy/shared/feedback_gesture_detector.dart';
import 'package:flutter/material.dart';

class AnimatedGestureDetector extends StatefulWidget {
  const AnimatedGestureDetector({
    super.key,
    this.scaleFactor = 0.98,
    this.feedback = true,
    this.duration = const Duration(milliseconds: 100),
    this.alignment = Alignment.center,
    this.behavior = HitTestBehavior.opaque,
    this.onTapUp,
    required this.child,
  });

  final Widget child;
  final double scaleFactor;
  final Duration duration;
  final Alignment alignment;
  final bool feedback;
  final HitTestBehavior behavior;
  final VoidCallback? onTapUp;

  @override
  State<AnimatedGestureDetector> createState() =>
      _AnimatedGestureDetectorState();
}

class _AnimatedGestureDetectorState extends State<AnimatedGestureDetector> {
  double scale = 1.0;

  @override
  Widget build(BuildContext context) {
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    return GestureDetector(
      behavior: widget.behavior,
      onTapUp: (details) {
        setState(() => scale = 1.0);

        if (widget.feedback) HapticFeedbackType.light.call();

        widget.onTapUp?.call();
      },
      onTapDown: (details) {
        if (!reduceMotion) setState(() => scale = widget.scaleFactor);
      },
      onTapCancel: () {
        if (scale != 1) setState(() => scale = 1);
      },
      child: AnimatedScale(
        scale: reduceMotion ? 1 : scale,
        alignment: widget.alignment,
        duration: reduceMotion ? Duration.zero : widget.duration,
        child: widget.child,
      ),
    );
  }
}
