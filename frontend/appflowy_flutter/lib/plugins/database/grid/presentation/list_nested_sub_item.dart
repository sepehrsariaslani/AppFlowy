import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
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


/// Local disclosure state only. Each primary group supplies its own visible IDs.
class GroupedListCollapse {
  final _collapsed = <String, Set<String>>{};

  bool isCollapsed(String groupId, String rowId) =>
      _collapsed[groupId]?.contains(rowId) ?? false;

  List<SubItemEntry> project(
    SubItemTree tree,
    String groupId,
    Iterable<String> rowIds,
  ) =>
      tree.project(rowIds, _collapsed[groupId] ?? const <String>{});

  void toggle(String groupId, String rowId) {
    final group = _collapsed.putIfAbsent(groupId, () => <String>{});
    if (!group.add(rowId)) group.remove(rowId);
    if (group.isEmpty) _collapsed.remove(groupId);
  }

  void remove(String groupId) => _collapsed.remove(groupId);

  void clear() => _collapsed.clear();
}
