import 'package:flutter/foundation.dart';

/// Recent closed document IDs in the active workspace, never plugin objects.
class ClosedTabHistory extends ChangeNotifier {
  final List<String> _ids = [];
  static const capacity = 30;
  String? get last => _ids.isEmpty ? null : _ids.last;

  void record(String id) {
    if (id.isEmpty) return;
    _ids.remove(id);
    _ids.add(id);
    if (_ids.length > capacity) _ids.removeAt(0);
    notifyListeners();
  }

  void remove(String id) {
    if (_ids.remove(id)) notifyListeners();
  }

  void clear() {
    _ids.clear();
    notifyListeners();
  }
}
