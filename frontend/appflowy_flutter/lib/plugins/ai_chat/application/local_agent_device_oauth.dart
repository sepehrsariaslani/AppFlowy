import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:http/http.dart' as http;

/// RFC 8628 public-client device flow for explicitly configured trusted
/// same-origin endpoints. No discovery, client secret, or persisted tokens.
class LocalAgentOAuthConfig {
  const LocalAgentOAuthConfig({
    required this.resourceUrl, required this.deviceUrl,
    required this.tokenUrl, required this.clientId,
    this.revokeUrl = '', this.scope = '',
  });
  final String resourceUrl, deviceUrl, tokenUrl, clientId, revokeUrl, scope;

  bool allows(String endpoint) =>
      isAllowedRemoteMcpUrl(resourceUrl) &&
      isAllowedRemoteMcpUrl(endpoint) &&
      endpoint.length <= 2048 &&
      Uri.parse(endpoint).origin == Uri.parse(resourceUrl).origin;

  bool get isValid => allows(deviceUrl) && allows(tokenUrl) &&
      (revokeUrl.isEmpty || allows(revokeUrl)) &&
      clientId.trim().isNotEmpty && clientId.length <= 512 &&
      scope.length <= 2048 &&
      !RegExp(r'[\r\n\x00]').hasMatch(clientId + scope);
}

class LocalAgentOAuthError implements Exception {
  const LocalAgentOAuthError(this.code);
  final String code;
}

String _requiredString(Map<String, dynamic> data, String key, int limit) {
  final value = data[key];
  if (value is! String || value.trim().isEmpty || value.length > limit ||
      RegExp(r'[\r\n\x00]').hasMatch(value)) {
    throw const LocalAgentOAuthError('invalid');
  }
  return value;
}

int _seconds(Object? value, {required int max}) {
  if (value is! int || value <= 0 || value > max) {
    throw const LocalAgentOAuthError('invalid');
  }
  return value;
}

class LocalAgentDeviceChallenge {
  const LocalAgentDeviceChallenge({
    required this.deviceCode, required this.userCode, required this.verificationUrl,
    required this.expiresAt, required this.interval,
  });
  final String deviceCode, userCode, verificationUrl;
  final DateTime expiresAt;
  final Duration interval;
}

class LocalAgentOAuthToken {
  const LocalAgentOAuthToken({
    required this.accessToken, required this.expiresAt, this.refreshToken,
  });
  final String accessToken;
  final String? refreshToken;
  final DateTime expiresAt;

  bool get usable => DateTime.now().add(const Duration(seconds: 15)).isBefore(expiresAt);
}

class LocalAgentOAuthClient {
  LocalAgentOAuthClient(this.config, {
    http.Client? client,
    this.requestDeadline = const Duration(seconds: 20),
  }) : _client = client ?? http.Client() {
    if (!config.isValid || requestDeadline <= Duration.zero) {
      _client.close();
      throw const LocalAgentOAuthError('invalid');
    }
  }
  final LocalAgentOAuthConfig config;
  final http.Client _client;
  final Duration requestDeadline;
  bool _closed = false;
  void close() {
    if (_closed) return;
    _closed = true;
    _client.close();
  }

  void _check(bool Function() valid) {
    if (_closed || !valid()) throw const LocalAgentOAuthError('cancelled');
  }

  Future<(int, Map<String, dynamic>)> _post(
    String url, Map<String, String> fields, bool Function() valid, {
    bool emptySuccess = false,
  }) async {
    _check(valid);
    if (!config.allows(url)) throw const LocalAgentOAuthError('invalid');
    final request = http.Request('POST', Uri.parse(url))
      ..followRedirects = false
      ..headers['Accept'] = 'application/json'
      ..bodyFields = fields;
    try {
      // A single deadline includes headers and the entire body, rather than
      // allowing an endpoint to keep the request alive by trickling bytes.
      return await (() async {
        final response = await _client.send(request);
        _check(valid);
        if (response.statusCode >= 300 && response.statusCode < 400 ||
            (response.contentLength ?? 0) > 65536) {
          throw const LocalAgentOAuthError('invalid');
        }
        final bytes = BytesBuilder(copy: false);
        await for (final chunk in response.stream) {
          _check(valid);
          if (chunk.length > 65536 - bytes.length) {
            throw const LocalAgentOAuthError('invalid');
          }
          bytes.add(chunk);
        }
        _check(valid);
        if (emptySuccess && response.statusCode == 200) {
          return (200, <String, dynamic>{});
        }
        final json = jsonDecode(utf8.decode(bytes.takeBytes()));
        if (json is! Map<String, dynamic>) throw const LocalAgentOAuthError('invalid');
        return (response.statusCode, json);
      })().timeout(requestDeadline);
    } on TimeoutException {
      close();
      // The endpoint may have accepted the request. Do not retry it here.
      throw const LocalAgentOAuthError('timeout');
    } on LocalAgentOAuthError {
      close();
      rethrow;
    } catch (_) {
      close();
      throw const LocalAgentOAuthError('invalid');
    }
  }

  Future<LocalAgentDeviceChallenge> start(bool Function() valid) async {
    final (status, data) = await _post(config.deviceUrl, {
      'client_id': config.clientId,
      if (config.scope.isNotEmpty) 'scope': config.scope,
    }, valid,);
    if (status != 200) throw const LocalAgentOAuthError('denied');
    final url = _requiredString(data, 'verification_uri', 2048);
    // Display and open only the explicitly trusted origin. Never auto-open
    // verification_uri_complete or transmit the device code to the browser.
    if (!config.allows(url)) throw const LocalAgentOAuthError('invalid');
    return LocalAgentDeviceChallenge(
      deviceCode: _requiredString(data, 'device_code', 8192),
      userCode: _requiredString(data, 'user_code', 128),
      verificationUrl: url,
      expiresAt: DateTime.now().add(Duration(seconds: _seconds(data['expires_in'], max: 1800))),
      interval: Duration(seconds: _seconds(data['interval'] ?? 5, max: 120)),
    );
  }

  LocalAgentOAuthToken _token(Map<String, dynamic> data, {String? oldRefresh}) {
    if (data['token_type'] is! String ||
        (data['token_type'] as String).toLowerCase() != 'bearer') {
      throw const LocalAgentOAuthError('invalid');
    }
    final access = _requiredString(data, 'access_token', 8192);
    // Reject whitespace and control characters in bearer credentials.
    if (RegExp(r'\s').hasMatch(access)) throw const LocalAgentOAuthError('invalid');
    final refresh = data.containsKey('refresh_token')
        ? _requiredString(data, 'refresh_token', 8192) : oldRefresh;
    return LocalAgentOAuthToken(accessToken: access, refreshToken: refresh,
      expiresAt: DateTime.now().add(Duration(seconds: _seconds(data['expires_in'], max: 86400))),);
  }

  Future<LocalAgentOAuthToken> poll(
    LocalAgentDeviceChallenge challenge, bool Function() valid,
  ) async {
    var interval = challenge.interval;
    while (DateTime.now().add(interval).isBefore(challenge.expiresAt)) {
      _check(valid);
      await Future<void>.delayed(interval);
      _check(valid);
      if (!DateTime.now().isBefore(challenge.expiresAt)) break;
      final (status, data) = await _post(config.tokenUrl, {
        'client_id': config.clientId,
        'grant_type': 'urn:ietf:params:oauth:grant-type:device_code',
        'device_code': challenge.deviceCode,
      }, valid,);
      if (status == 200) {
        if (!DateTime.now().isBefore(challenge.expiresAt)) {
          throw const LocalAgentOAuthError('expired');
        }
        return _token(data);
      }
      if (status == 400 && data['error'] == 'authorization_pending') continue;
      if (status == 400 && data['error'] == 'slow_down') {
        interval += const Duration(seconds: 5);
        continue;
      }
      throw LocalAgentOAuthError(data['error'] == 'expired_token' ? 'expired' : 'denied');
    }
    throw const LocalAgentOAuthError('expired');
  }

  Future<LocalAgentOAuthToken> refresh(LocalAgentOAuthToken previous, bool Function() valid) async {
    final refresh = previous.refreshToken;
    if (refresh == null) throw const LocalAgentOAuthError('invalid');
    final (status, data) = await _post(config.tokenUrl, {
      'client_id': config.clientId, 'grant_type': 'refresh_token', 'refresh_token': refresh,
    }, valid,);
    if (status != 200) throw const LocalAgentOAuthError('denied');
    return _token(data, oldRefresh: refresh);
  }

  /// Explicitly revoke both access and refresh tokens. HTTP 200 confirms
  /// endpoint acceptance, not reversal of earlier external actions.
  Future<void> revoke(LocalAgentOAuthToken token, bool Function() valid) async {
    if (config.revokeUrl.isEmpty) throw const LocalAgentOAuthError('invalid');
    for (final (value, hint) in [
      (token.refreshToken, 'refresh_token'), (token.accessToken, 'access_token'),
    ]) {
      if (value == null) continue;
      final (status, _) = await _post(config.revokeUrl, {
        'client_id': config.clientId, 'token': value, 'token_type_hint': hint,
      }, valid, emptySuccess: true,);
      if (status != 200) throw const LocalAgentOAuthError('denied');
    }
  }
}
