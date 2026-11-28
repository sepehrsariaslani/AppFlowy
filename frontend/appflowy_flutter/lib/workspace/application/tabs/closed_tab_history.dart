import 'package:flutter/foundation.dart';

/// Recent closed document IDs in the active workspace, never plugin objects.
class ClosedTabHistory extends ChangeNotifier {
  final List<String> _ids = [];
  int _revision = 0;
  int get revision => _revision;
  List<String> get ids => List.unmodifiable(_ids);

  void restore(Iterable<String> ids, Set<String> allowed) {
    _ids.clear();
    for (final id in ids) {
      if (id.isEmpty || !allowed.contains(id)) continue;
      _ids.remove(id);
      _ids.add(id);
      if (_ids.length > capacity) _ids.removeAt(0);
    }
    ++_revision;
    notifyListeners();
  }
  static const capacity = 30;
  String? get last => _ids.isEmpty ? null : _ids.last;

  void record(String id) {
    if (id.isEmpty) return;
    _ids.remove(id);
    _ids.add(id);
    if (_ids.length > capacity) _ids.removeAt(0);
    ++_revision;
    notifyListeners();
  }

  void remove(String id) {
    if (_ids.remove(id)) {
      ++_revision;
      notifyListeners();
    }
  }

  void clear() {
    _ids.clear();
    ++_revision;
    notifyListeners();
  }
}
