class TabOrder {
  static int indexAfterClose(int selected, int removed, int remaining) {
    if (remaining <= 0) return 0;
    final index = removed < selected ? selected - 1 : selected;
    return index.clamp(0, remaining - 1).toInt();
  }

  static List<T>? reorder<T>(List<T> items, int oldIndex, int newIndex,
      bool Function(T) isPinned,) {
    if (oldIndex < 0 || oldIndex >= items.length ||
        newIndex < 0 || newIndex > items.length) {
      return null;
    }
    final item = items[oldIndex];
    final copy = List<T>.of(items)..removeAt(oldIndex);
    var target = newIndex > oldIndex ? newIndex - 1 : newIndex;
    final pinned = copy.where(isPinned).length;
    // Keep pinned tabs in their own contiguous leading group.
    target = isPinned(item)
        ? target.clamp(0, pinned).toInt()
        : target.clamp(pinned, copy.length).toInt();
    if (target == oldIndex) return null;
    copy.insert(target, item);
    return copy;
  }
}
