/// Preserve order while rejecting invalid, duplicate, or ancestor IDs.
List<T> visibleTreeChildren<T>(Iterable<T> children, String Function(T) idOf, Set<String> ancestors) {
  final seen = {...ancestors};
  return children.where((child) {
    final id = idOf(child);
    return id.isNotEmpty && seen.add(id);
  }).toList(growable: false);
}

/// Limit indentation, not depth, so deeply nested pages remain reachable.
double mobileTreeIndent(int level, double step, double availableWidth) {
  final maxIndent = (availableWidth - 180).clamp(0.0, 96.0).toDouble();
  return (level * step).clamp(0.0, maxIndent).toDouble();
}
