import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
import 'package:flutter/material.dart';

class GridSubItemIncludeMenu extends StatelessWidget {
  const GridSubItemIncludeMenu({
    super.key,
    required this.label,
    required this.labels,
    required this.value,
    required this.onChanged,
  });

  final String label;
  final Map<SubItemInclude, String> labels;
  final SubItemInclude value;
  final ValueChanged<SubItemInclude> onChanged;

  @override
  Widget build(BuildContext context) => Wrap(
        spacing: 8,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Text(label),
          DropdownButton<SubItemInclude>(
            value: value,
            items: [
              for (final mode in SubItemInclude.values)
                DropdownMenuItem(value: mode, child: Text(labels[mode]!)),
            ],
            onChanged: (mode) {
              if (mode != null) onChanged(mode);
            },
          ),
        ],
      );
}

class GridSubItemBranchButtons extends StatelessWidget {
  const GridSubItemBranchButtons({
    super.key,
    required this.expandLabel,
    required this.collapseLabel,
    required this.canExpand,
    required this.canCollapse,
    required this.onChanged,
  });

  final String expandLabel, collapseLabel;
  final bool canExpand, canCollapse;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) => Wrap(
        spacing: 8,
        children: [
          TextButton(
            onPressed: canExpand ? () => onChanged(false) : null,
            child: Text(expandLabel),
          ),
          TextButton(
            onPressed: canCollapse ? () => onChanged(true) : null,
            child: Text(collapseLabel),
          ),
        ],
      );
}
