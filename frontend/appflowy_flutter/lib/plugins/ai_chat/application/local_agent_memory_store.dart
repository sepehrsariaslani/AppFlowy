import 'dart:async';
import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

const maxLocalAgentMemoryCharacters = 4000;

bool isValidLocalAgentMemory(String value) =>
    value.runes.length <= maxLocalAgentMemoryCharacters &&
    !value.contains(String.fromCharCode(0));

/// Account, workspace and agent are separate scope components. JSON encoding
/// prevents delimiter collisions in preferences keys.
class LocalAgentMemoryScope {
  const LocalAgentMemoryScope({
    required this.accountId,
    required this.workspaceId,
    required this.agentId,
  });

  final String accountId;
  final String workspaceId;
  final String agentId;

  String get key {
    if ([accountId, workspaceId, agentId].any((id) => id.trim().isEmpty)) {
      throw ArgumentError('Invalid agent memory scope');
    }
    final encoded = base64Url.encode(utf8.encode(jsonEncode(
      [accountId, workspaceId, agentId],
    ),),);
    return 'appflowy.localAgentMemory.v1.$encoded';
  }
}

/// Explicit notes, never conversation harvesting. Preferences are not a
/// credential vault and are not encrypted by this store.
class LocalAgentMemoryStore {
  const LocalAgentMemoryStore();

  static final Map<String, Future<void>> _writeQueues = {};

  String _read(SharedPreferences preferences, String key) {
    final raw = preferences.getString(key);
    if (raw == null) return '';
    final data = jsonDecode(raw);
    if (data is! Map || data['version'] != 1 ||
        data['note'] is! String || !isValidLocalAgentMemory(data['note'] as String)) {
      throw const FormatException('Invalid agent memory');
    }
    return data['note'] as String;
  }

  Future<String> load(LocalAgentMemoryScope scope) async {
    final preferences = await SharedPreferences.getInstance();
    await preferences.reload();
    return _read(preferences, scope.key);
  }

  /// Detect stale edits within the client. This is not a cross-process CAS.
  /// Blank notes remove the key instead of keeping a tombstone with content.
  Future<bool> replace({
    required LocalAgentMemoryScope scope,
    required String expected,
    required String note,
    required bool Function() stillValid,
  }) async {
    if (!isValidLocalAgentMemory(note)) throw ArgumentError('Invalid memory');
    final key = scope.key;
    final previous = _writeQueues[key] ?? Future<void>.value();
    final done = Completer<void>();
    _writeQueues[key] = done.future;
    try {
      await previous;
      final preferences = await SharedPreferences.getInstance();
      await preferences.reload();
      if (!stillValid() || _read(preferences, key) != expected) return false;
      final next = note.trim().isEmpty ? '' : note;
      if (next == expected) return true;
      final saved = next.isEmpty
          ? await preferences.remove(key)
          : await preferences.setString(key, jsonEncode({
              'version': 1,
              'note': next,
            }),);
      if (!saved) throw StateError('Memory write not confirmed');
      await preferences.reload();
      return _read(preferences, key) == next;
    } finally {
      done.complete();
      if (identical(_writeQueues[key], done.future)) {
        unawaited(_writeQueues.remove(key));
      }
    }
  }
}
