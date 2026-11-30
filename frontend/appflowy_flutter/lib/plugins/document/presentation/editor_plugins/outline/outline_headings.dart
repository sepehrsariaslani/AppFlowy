import 'package:appflowy_editor/appflowy_editor.dart';

import '../toggle/toggle_block_component.dart';

/// Collects headings in document order without materializing every block.
/// A nonmatching heading is still counted so the UI can distinguish an empty
/// document from an outline whose depth hides all headings.
({bool hasHeadings, List<Node> visible}) collectOutlineHeadings(
  Document document,
  num depth,
) {
  final iterator = NodeIterator(document: document, startNode: document.root);
  final visible = <Node>[];
  var hasHeadings = false;
  while (iterator.moveNext()) {
    final node = iterator.current;
    if (node.delta?.isNotEmpty != true) continue;

    final Object? level;
    if (node.type == HeadingBlockKeys.type) {
      level = node.attributes[HeadingBlockKeys.level];
    } else if (node.type == ToggleListBlockKeys.type) {
      level = node.attributes[ToggleListBlockKeys.level];
      if (level == null) continue;
    } else {
      continue;
    }

    hasHeadings = true;
    if (level is num && level <= depth) visible.add(node);
  }
  return (hasHeadings: hasHeadings, visible: visible);
}
