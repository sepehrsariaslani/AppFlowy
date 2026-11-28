import 'dart:convert';

import 'package:appflowy/core/config/kv.dart';
import 'package:appflowy/core/config/kv_keys.dart';

/// Serializes read-modify-write operations across page blocs without changing
/// the existing expandedViews preference format.
class PageTreeExpansionStore {
  static final shared = PageTreeExpansionStore();

  Future<void> _tail = Future<void>.value();
  final Map<String, int> _revisions = {};
  int _revision = 0;

  Future<void> update(KeyValueStorage storage, Map<String, bool> changes) {
    for (final id in changes.keys) {
      _revisions[id] = ++_revision;
    }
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

  int get revision => _revision;

  bool unchangedSince(String id, int cutoff) =>
      (_revisions[id] ?? 0) <= cutoff;

  /// A delayed navigation lookup must not override a more recent manual
  /// expand/collapse, or write for an obsolete workspace/page.
  Future<Set<String>> revealAncestors(
    KeyValueStorage storage, {
    required Iterable<String> ids,
    required int cutoff,
    required bool Function() stillCurrent,
  }) {
    final requested = ids.toSet();
    final applied = <String>{};
    final operation = _tail.then((_) async {
      if (!stillCurrent()) return;
      final values = decode(await storage.get(KVKeys.expandedViews));
      if (!stillCurrent()) return;
      for (final id in requested) {
        if (unchangedSince(id, cutoff)) {
          values[id] = true;
          applied.add(id);
        }
      }
      if (applied.isNotEmpty) {
        await storage.set(KVKeys.expandedViews, jsonEncode(values));
      }
    });
    _tail = operation.then<void>((_) {}, onError: (Object _, StackTrace __) {});
    return operation.then((_) => applied);
  }

  Future<bool> isExpanded(KeyValueStorage storage, String id) async {
    await _tail;
    return decode(await storage.get(KVKeys.expandedViews))[id] == true;
  }

  /// Collapse persisted descendants even when their widgets are not mounted.
  /// A later explicit expansion wins over this asynchronous lookup.
  Future<void> collapseDescendants(
    KeyValueStorage storage, {
    required Set<String> knownIds,
    required Future<bool> Function(String id) belongsToBranch,
    required bool Function() stillCurrent,
  }) async {
    final cutoff = _revision;
    await _tail;
    final snapshot = decode(await storage.get(KVKeys.expandedViews));
    if (!stillCurrent()) return;
    await update(storage, {
      for (final id in knownIds)
        if ((_revisions[id] ?? 0) <= cutoff) id: false,
    });
    final matched = <String>{};
    for (final id in snapshot.keys) {
      if (!stillCurrent()) return;
      if (!knownIds.contains(id) && await belongsToBranch(id)) {
        matched.add(id);
      }
    }
    if (!stillCurrent()) return;
    await update(storage, {
      for (final id in matched)
        if ((_revisions[id] ?? 0) <= cutoff) id: false,
    });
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
