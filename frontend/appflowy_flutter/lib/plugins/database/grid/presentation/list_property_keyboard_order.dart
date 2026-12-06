import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';

typedef ListPropertyOrderEntry = ({String id, bool primary});

String? adjacentListProperty(
  List<ListPropertyOrderEntry> fields,
  String id,
  int direction,
) {
  if (direction != -1 && direction != 1) return null;
  final index = fields.indexWhere((field) => field.id == id);
  final adjacent = index + direction;
  if (index < 0 || adjacent < 0 || adjacent >= fields.length ||
      fields[index].primary || fields[adjacent].primary) return null;
  final other = fields[adjacent].id;
  if (other.isEmpty || other == id ||
      fields.where((field) => field.id == id || field.id == other).length != 2) {
    return null;
  }
  return other;
}

class ListPropertyKeyboardOrder extends StatelessWidget {
  const ListPropertyKeyboardOrder({
    super.key,
    required this.onMove,
    required this.child,
  });

  final ValueChanged<int>? onMove;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final move = onMove;
    if (move == null) return child;
    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.arrowUp, alt: true, includeRepeats: false): () => move(-1),
        const SingleActivator(LogicalKeyboardKey.arrowDown, alt: true, includeRepeats: false): () => move(1),
      },
      child: child,
    );
  }
}
