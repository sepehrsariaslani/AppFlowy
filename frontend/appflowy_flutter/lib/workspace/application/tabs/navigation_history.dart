import 'package:flutter/foundation.dart';

/// Session-only history of visited pages in the active workspace.
/// It stores IDs, not page snapshots or reusable permission grants.
class NavigationHistory extends ChangeNotifier {
  final List<String> _ids = [];
  int _cursor = -1;
  int _revision = 0;
  static const capacity = 100;

  int get revision => _revision;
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
        index < 0 || index >= _ids.length) return false;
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
