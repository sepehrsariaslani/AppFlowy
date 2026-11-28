import 'dart:convert';

import 'package:appflowy/core/config/kv.dart';
import 'package:appflowy/core/config/kv_keys.dart';

/// Serializes read-modify-write operations across page blocs without changing
/// the existing expandedViews preference format.
class PageTreeExpansionStore {
  Future<void> _tail = Future<void>.value();

  Future<void> update(KeyValueStorage storage, Map<String, bool> changes) {
    final operation = _tail.then((_) async {
      final values = decode(await storage.get(KVKeys.expandedViews));
      for (final entry in changes.entries) {
        if (entry.value) {
          values[entry.key] = true;
        } else {
          values.remove(entry.key);
        }
      }
      await storage.set(KVKeys.expandedViews, jsonEncode(values));
    });
    // One storage error must not poison the queue for future writes.
    _tail = operation.then<void>((_) {}, onError: (Object _, StackTrace __) {});
    return operation;
  }

  Future<bool> isExpanded(KeyValueStorage storage, String id) async {
    await _tail;
    return decode(await storage.get(KVKeys.expandedViews))[id] == true;
  }

  static Map<String, bool> decode(String? raw) {
    if (raw == null) return {};
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! Map) return {};
      return {
        for (final entry in decoded.entries)
          if (entry.key is String && entry.value == true)
            entry.key as String: true,
      };
    } on FormatException {
      return {};
    }
  }
}
