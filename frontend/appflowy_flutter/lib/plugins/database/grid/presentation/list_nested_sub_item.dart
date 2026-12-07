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


typedef ListSubgroupScope = ({String fieldId, String sectionId});

/// Local disclosure state only. Each group or subgroup supplies its visible IDs.
class GroupedListCollapse {
  final _collapsed = <(String, ListSubgroupScope?), Set<String>>{};

  bool isCollapsed(String groupId, String rowId, {ListSubgroupScope? subgroup}) =>
      _collapsed[(groupId, subgroup)]?.contains(rowId) ?? false;

  List<SubItemEntry> project(
    SubItemTree tree,
    String groupId,
    Iterable<String> rowIds, {
    ListSubgroupScope? subgroup,
  }) =>
      tree.project(rowIds, _collapsed[(groupId, subgroup)] ?? const <String>{});

  void toggle(String groupId, String rowId, {ListSubgroupScope? subgroup}) {
    final scope = (groupId, subgroup);
    final group = _collapsed.putIfAbsent(scope, () => <String>{});
    if (!group.add(rowId)) group.remove(rowId);
    if (group.isEmpty) _collapsed.remove(scope);
  }

  void setBranches(
    String groupId,
    Set<String> branchIds, {
    required bool collapse,
    ListSubgroupScope? subgroup,
  }) {
    if (branchIds.isEmpty) return;
    final scope = (groupId, subgroup);
    final group = _collapsed.putIfAbsent(scope, () => <String>{});
    if (collapse) {
      group.addAll(branchIds);
    } else {
      group.removeAll(branchIds);
    }
    if (group.isEmpty) _collapsed.remove(scope);
  }

  void remove(String groupId) =>
      _collapsed.removeWhere((scope, _) => scope.$1 == groupId);

  void clear() => _collapsed.clear();
}

class ListHierarchyBranchButtons extends StatelessWidget {
  const ListHierarchyBranchButtons({
    super.key,
    required this.expandLabel,
    required this.collapseLabel,
    this.onExpand,
    this.onCollapse,
  });

  final String expandLabel, collapseLabel;
  final VoidCallback? onExpand, onCollapse;

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: 4,
      children: [
        TextButton(onPressed: onExpand, child: Text(expandLabel)),
        TextButton(onPressed: onCollapse, child: Text(collapseLabel)),
      ],
    );
  }
}
