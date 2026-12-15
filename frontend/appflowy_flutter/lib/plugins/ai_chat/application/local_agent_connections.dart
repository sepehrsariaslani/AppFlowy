import 'dart:async';
import 'dart:convert';

import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:shared_preferences/shared_preferences.dart';

const maxLocalAgentConnections = 20;

/// Public endpoint metadata only. Tokens are held by LocalAgentMcpGrant.
class LocalAgentConnection {
  LocalAgentConnection({
    required this.id, required this.name, required this.label,
    required this.url, required List<String> allowedTools, this.enabled = true,
  }) : allowedTools = List.unmodifiable(allowedTools);

  factory LocalAgentConnection.fromJson(Map<String, dynamic> json) {
    final connection = LocalAgentConnection(
      id: json['id'] as String, name: json['name'] as String,
      label: json['label'] as String, url: json['url'] as String,
      allowedTools: List<String>.from(json['tools'] as List),
      enabled: json['enabled'] as bool,
    );
    if (!connection.isValid) throw const FormatException('Invalid connection');
    return connection;
  }

  final String id;
  final String name;
  final String label;
  final String url;
  final List<String> allowedTools;
  final bool enabled;

  LocalAgentMcpGrant grant([String authorization = '', DateTime? expiresAt]) => LocalAgentMcpGrant(
    label: label, url: url, allowedTools: allowedTools, authorization: authorization,
    authorizationExpiresAt: expiresAt,
  );

  bool get isValid => id.isNotEmpty && id.length <= 128 &&
      name.trim().isNotEmpty && name.runes.length <= 100 && grant().isValid;

  LocalAgentConnection withEnabled(bool value) => LocalAgentConnection(
    id: id, name: name, label: label, url: url, allowedTools: allowedTools,
    enabled: value,
  );

  Map<String, Object?> toJson() => {
    'id': id, 'name': name, 'label': label, 'url': url,
    'tools': allowedTools, 'enabled': enabled,
  };
}

bool validLocalAgentCatalog(List<LocalAgentConnection> entries) =>
    entries.length <= maxLocalAgentConnections &&
    entries.every((entry) => entry.isValid) &&
    entries.map((entry) => entry.id).toSet().length == entries.length &&
    entries.map((entry) => entry.label).toSet().length == entries.length;

String catalogSnapshot(List<LocalAgentConnection> entries) =>
    jsonEncode(entries.map((entry) => entry.toJson()).toList());

bool currentLocalAgentConnections(
  List<LocalAgentConnection> approved, List<LocalAgentConnection> current,
) => approved.isNotEmpty && approved.every((selected) => selected.enabled &&
    current.any((entry) => entry.enabled &&
        jsonEncode(entry.toJson()) == jsonEncode(selected.toJson()),),);

class LocalAgentConnectionScope {
  const LocalAgentConnectionScope(this.accountId, this.workspaceId);
  final String accountId;
  final String workspaceId;
  String get key {
    if (accountId.trim().isEmpty || workspaceId.trim().isEmpty) {
      throw ArgumentError('Invalid connection scope');
    }
    final encoded = base64Url.encode(utf8.encode(jsonEncode([accountId, workspaceId])));
    return 'appflowy.localAgentConnections.v1.$encoded';
  }
}

class LocalAgentConnectionStore {
  const LocalAgentConnectionStore();
  static final _queues = <String, Future<void>>{};

  List<LocalAgentConnection> _read(SharedPreferences preferences, String key) {
    final raw = preferences.getString(key);
    if (raw == null) return const [];
    final data = jsonDecode(raw);
    if (data is! Map || data['version'] != 1 || data['connections'] is! List) {
      throw const FormatException('Invalid connection catalog');
    }
    final entries = (data['connections'] as List).map((value) =>
      LocalAgentConnection.fromJson(Map<String, dynamic>.from(value as Map)),
    ).toList(growable: false);
    if (!validLocalAgentCatalog(entries)) throw const FormatException('Invalid catalog');
    return entries;
  }

  Future<List<LocalAgentConnection>> load(LocalAgentConnectionScope scope) async {
    final preferences = await SharedPreferences.getInstance();
    await preferences.reload();
    return _read(preferences, scope.key);
  }

  Future<bool> replace({
    required LocalAgentConnectionScope scope,
    required List<LocalAgentConnection> expected,
    required List<LocalAgentConnection> entries,
    required bool Function() stillValid,
  }) async {
    if (!validLocalAgentCatalog(entries)) throw ArgumentError('Invalid catalog');
    final key = scope.key;
    final before = catalogSnapshot(expected);
    final after = catalogSnapshot(entries);
    final previous = _queues[key] ?? Future<void>.value();
    final done = Completer<void>();
    _queues[key] = done.future;
    try {
      await previous;
      final preferences = await SharedPreferences.getInstance();
      await preferences.reload();
      if (!stillValid() || catalogSnapshot(_read(preferences, key)) != before) return false;
      if (before == after) return true;
      final saved = entries.isEmpty ? await preferences.remove(key) :
          await preferences.setString(key, '{"version":1,"connections":$after}');
      if (!saved) throw StateError('Catalog save unconfirmed');
      await preferences.reload();
      return catalogSnapshot(_read(preferences, key)) == after;
    } finally {
      done.complete();
      if (identical(_queues[key], done.future)) {
        unawaited(_queues.remove(key));
      }
    }
  }
}

class LocalAgentConnectionSelection {
  LocalAgentConnectionSelection(this.connection, this.grant);
  final LocalAgentConnection connection;
  final LocalAgentMcpGrant grant;
}
