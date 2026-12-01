import 'package:flutter/material.dart';

/// Adds an explicit button role to a mobile database row's existing tap target.
///
/// The gesture remains available to pointer input while the matching semantic
/// action gives screen readers the same row-opening behavior.
class MobileRowCardTapTarget extends StatelessWidget {
  const MobileRowCardTapTarget({
    super.key,
    required this.child,
    required this.onTap,
  });

  final Widget child;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      onTap: onTap,
      child: GestureDetector(
        excludeFromSemantics: true,
        onTap: onTap,
        behavior: HitTestBehavior.opaque,
        child: child,
      ),
    );
  }
}
