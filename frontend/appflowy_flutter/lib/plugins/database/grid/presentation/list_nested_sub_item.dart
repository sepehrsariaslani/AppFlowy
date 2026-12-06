import 'package:flutter/material.dart';

/// Indentation and disclosure for a row already returned by the visible list.
class ListNestedSubItem extends StatelessWidget {
  const ListNestedSubItem({
    super.key,
    required this.depth,
    required this.expanded,
    required this.expandLabel,
    required this.collapseLabel,
    required this.child,
    this.onToggle,
  });

  final int depth;
  final bool expanded;
  final String expandLabel, collapseLabel;
  final Widget child;
  final VoidCallback? onToggle;

  @override
  Widget build(BuildContext context) {
    final label = expanded ? collapseLabel : expandLabel;

    return Padding(
      padding: EdgeInsetsDirectional.only(start: (depth.clamp(0, 5) * 12).toDouble()),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 44,
            child: onToggle == null ? null : IconButton(
              tooltip: label,
              icon: Icon(expanded ? Icons.expand_more : Icons.chevron_right),
              onPressed: onToggle,
            ),
          ),
          Expanded(child: child),
        ],
      ),
    );
  }
}
