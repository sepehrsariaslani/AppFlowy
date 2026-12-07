import 'dart:convert';

import 'package:appflowy/core/config/kv.dart';

typedef SavedTab = ({String id, bool pinned});

/// Device-local workspace session. No document content, tokens or access
/// grants are stored. A null active ID means an empty selected tab.
class TabSession {
  TabSession({required Iterable<SavedTab> tabs, required this.activeId,
    Iterable<String> history = const [], int historyCursor = -1,
    Iterable<String> closed = const [],})
      : tabs = _normalize(tabs),
        history = List.unmodifiable(history.take(100)),
        historyCursor = historyCursor,
        closed = List.unmodifiable(closed.take(30));

  static const capacity = 50;
  final List<SavedTab> tabs;
  final String? activeId;
  final List<String> history;
  final int historyCursor;
  final List<String> closed;

  static List<SavedTab> _normalize(Iterable<SavedTab> tabs) {
    final ids = <String>{};
    final valid = <SavedTab>[];
    for (final tab in tabs) {
      if (tab.id.isEmpty || !ids.add(tab.id)) continue;
      valid.add(tab);
      if (valid.length == capacity) break;
    }
    return List.unmodifiable([
      ...valid.where((tab) => tab.pinned),
      ...valid.where((tab) => !tab.pinned),
    ]);
  }

  String encode() => jsonEncode({
    'version': 1,
    'tabs': [for (final tab in tabs) {'id': tab.id, 'pinned': tab.pinned}],
    'activeId': activeId,
    'history': history,
    'historyCursor': historyCursor,
    'closed': closed,
  });

  static TabSession? decode(String? raw) {
    if (raw == null) return null;
    try {
      final value = jsonDecode(raw);
      if (value is! Map || value['version'] != 1 || value['tabs'] is! List) {
        return null;
      }
      final active = value['activeId'];
      if (active != null && active is! String) return null;
      final tabs = <SavedTab>[];
      for (final tab in value['tabs'] as List) {
        if (tab is Map && tab['id'] is String && tab['pinned'] is bool) {
          tabs.add((id: tab['id'] as String, pinned: tab['pinned'] as bool));
        }
      }
      final history = value['history'];
      final closed = value['closed'];
      final cursor = value['historyCursor'];
      // Old v1 snapshots have no history. Keep backwards compatibility.
      // Preserve list positions for malformed entries until restore filters them.
      return TabSession(tabs: tabs, activeId: active as String?,
        history: history is List ? history.map((id) => id is String ? id : '') : const [],
        historyCursor: cursor is int ? cursor : -1,
        closed: closed is List ? closed.whereType<String>() : const [],);
    } on FormatException {
      return null;
    }
  }
}

class TabSessionStore {
  TabSessionStore(this.storage);
  final KeyValueStorage storage;
  static Future<void> _tail = Future<void>.value();

  static String key(String account, String workspace) =>
      'notion.tabSession.v1.${Uri.encodeComponent(account)}.${Uri.encodeComponent(workspace)}';

  Future<TabSession?> read(String account, String workspace) async {
    await _tail;
    return TabSession.decode(await storage.get(key(account, workspace)));
  }

  Future<void> write(String account, String workspace, TabSession session) {
    final storageKey = key(account, workspace);
    final raw = session.encode();
    final operation = _tail.then((_) => storage.set(storageKey, raw));
    _tail = operation.then<void>((_) {}, onError: (Object _, StackTrace __) {});
    return operation;
  }
}
