const maxDonutCategoryOrder = 100;

List<String> parseDonutCategoryOrder(Object? raw) {
  if (raw is! List) return const [];
  final order = <String>[];
  final seen = <String>{};
  for (final item in raw) {
    if (item is String && item.isNotEmpty && seen.add(item)) {
      order.add(item);
      if (order.length == maxDonutCategoryOrder) break;
    }
  }
  return List.unmodifiable(order);
}

List<String> orderDonutCategoryLabels({
  required List<String> visibleLabels,
  required List<String> savedOrder,
}) {
  final remaining = visibleLabels.toSet();
  final order = <String>[];
  for (final label in savedOrder) {
    if (remaining.remove(label)) order.add(label);
  }
  for (final label in visibleLabels) {
    if (remaining.remove(label)) order.add(label);
  }
  return order;
}

List<String> moveDonutCategory({
  required List<String> visibleLabels,
  required List<String> savedOrder,
  required int fromIndex,
  required int toIndex,
}) {
  final visibleOrder = orderDonutCategoryLabels(
    visibleLabels: visibleLabels,
    savedOrder: savedOrder,
  );
  if (fromIndex < 0 || fromIndex >= visibleOrder.length ||
      toIndex < 0 || toIndex >= visibleOrder.length || fromIndex == toIndex) {
    return parseDonutCategoryOrder(savedOrder);
  }
  final moved = visibleOrder.removeAt(fromIndex);
  visibleOrder.insert(toIndex, moved);
  final visible = visibleLabels.toSet();
  final hiddenOrder = savedOrder.where((label) => !visible.contains(label));
  return parseDonutCategoryOrder([...visibleOrder, ...hiddenOrder]);
}
