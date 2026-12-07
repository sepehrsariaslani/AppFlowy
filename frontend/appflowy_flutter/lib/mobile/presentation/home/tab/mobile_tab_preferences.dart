import 'dart:convert';

import 'package:appflowy/core/config/kv.dart';

/// Stored order is a full permutation of the supported tabs. Corrupt,
/// duplicate, missing and future values never produce an invalid controller.
class MobileTabPreferences {
  MobileTabPreferences({required Iterable<int> order, required int selected,
    required this.count,})
      : order = normalize(order, count),
        selected = selected >= 0 && selected < count ? selected : 0;

  final int count;
  final List<int> order;
  final int selected;

  static List<int> normalize(Iterable<int> source, int count) {
    final ids = <int>{};
    for (final id in source) {
      if (id >= 0 && id < count) ids.add(id);
    }
    for (var id = 0; id < count; id++) {
      ids.add(id);
    }
    return List.unmodifiable(ids);
  }

  MobileTabPreferences select(int index) {
    if (index < 0 || index >= order.length) return this;
    return MobileTabPreferences(order: order, selected: order[index], count: count);
  }

  MobileTabPreferences reorder(int from, int to) {
    if (from < 0 || from >= order.length || to < 0 || to >= order.length || from == to) return this;
    final next = [...order];
    next.insert(to, next.removeAt(from));
    return MobileTabPreferences(order: next, selected: selected, count: count);
  }

  String encode() => jsonEncode({'version': 1, 'order': order, 'selected': selected});

  static MobileTabPreferences decode(String? raw, int count) {
    try {
      final value = raw == null ? null : jsonDecode(raw);
      if (value is Map && value['version'] == 1 && value['order'] is List) {
        final selected = value['selected'];
        return MobileTabPreferences(order: (value['order'] as List).whereType<int>(),
          selected: selected is int ? selected : 0, count: count,);
      }
    } on FormatException {
      // Ignore corrupt preferences, not the workspace itself.
    }
    return MobileTabPreferences(order: const [], selected: 0, count: count);
  }
}

/// One snapshot per account/workspace, serialized across bloc lifetimes so
/// leaving and immediately returning to a workspace cannot read an older write.
class MobileTabPreferenceStore {
  MobileTabPreferenceStore(this.storage, this.key);
  final KeyValueStorage storage;
  final String key;
  static Future<void> _tail = Future<void>.value();

  static String scopedKey(String account, String workspace) =>
      'notion.mobileTabs.v1.${jsonEncode([account, workspace])}';

  Future<MobileTabPreferences> read(int count) async {
    await _tail;
    return MobileTabPreferences.decode(await storage.get(key), count);
  }

  Future<void> write(MobileTabPreferences preferences) {
    final raw = preferences.encode();
    final pending = _tail.then((_) => storage.set(key, raw));
    _tail = pending.then<void>((_) {}, onError: (Object _, StackTrace __) {});
    return pending;
  }
}
