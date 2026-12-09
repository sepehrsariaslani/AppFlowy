import 'package:flutter/foundation.dart';

/// History of visited pages in the active workspace.
/// It stores IDs, not page snapshots or reusable permission grants.
class NavigationHistory extends ChangeNotifier {
  final List<String> _ids = [];
  int _cursor = -1;
  int _revision = 0;
  static const capacity = 100;

  int get revision => _revision;
  List<String> get ids => List.unmodifiable(_ids);
  int get cursor => _cursor;

  /// Rebuild history from the authorized view set, maintaining the cursor
  /// in the surviving sequence. Consecutive duplicates are coalesced.
  void restore(Iterable<String> ids, int cursor, Set<String> allowed) {
    final restored = <String>[];
    int selected = -1;
    var index = -1;
    for (final id in ids) {
      ++index;
      if (id.isEmpty || !allowed.contains(id)) continue;
      if (restored.isEmpty || restored.last != id) restored.add(id);
      if (index <= cursor) selected = restored.length - 1;
    }
    if (restored.length > capacity) {
      final extra = restored.length - capacity;
      restored.removeRange(0, extra);
      selected -= extra;
    }
    _ids..clear()..addAll(restored);
    _cursor = _ids.isEmpty ? -1 : selected.clamp(0, _ids.length - 1).toInt();
    ++_revision;
    notifyListeners();
  }
  String? get current => _cursor < 0 ? null : _ids[_cursor];
  bool get canBack => _cursor > 0;
  bool get canForward => _cursor >= 0 && _cursor < _ids.length - 1;

  void record(String id) {
    if (id.isEmpty || current == id) return;
    if (_cursor + 1 < _ids.length) {
      _ids.removeRange(_cursor + 1, _ids.length);
    }
    _ids.add(id);
    if (_ids.length > capacity) _ids.removeAt(0);
    _cursor = _ids.length - 1;
    ++_revision;
    notifyListeners();
  }

  ({String id, int index})? target(int offset) {
    if (offset != -1 && offset != 1) return null;
    final index = _cursor + offset;
    if (_cursor < 0 || index < 0 || index >= _ids.length) return null;
    return (id: _ids[index], index: index);
  }

  bool accept(int index, int revision) {
    if (revision != _revision || index < 0 || index >= _ids.length) return false;
    _cursor = index;
    ++_revision;
    notifyListeners();
    return true;
  }

  /// Remove an inaccessible destination only if this is still the lookup's
  /// original revision. Keep the current page and adjust its index.
  bool discardTarget(int index, int revision) {
    if (revision != _revision || index == _cursor ||
        index < 0 || index >= _ids.length) {
      return false;
    }
    _ids.removeAt(index);
    if (index < _cursor) --_cursor;
    ++_revision;
    notifyListeners();
    return true;
  }

  void clear() {
    _ids.clear();
    _cursor = -1;
    ++_revision;
    notifyListeners();
  }
}
