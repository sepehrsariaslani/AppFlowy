import 'package:appflowy/plugins/ai_chat/application/local_agent_connections.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_device_oauth.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:url_launcher/url_launcher.dart';

/// Only the access token and expiry leave this dialog; the refresh credential
/// and endpoint configuration are never persisted or passed to the Agent.
class LocalAgentOAuthAccess {
  const LocalAgentOAuthAccess(this.token, this.expiresAt);
  final String token;
  final DateTime expiresAt;
}

class LocalAgentDeviceOAuthDialog extends StatefulWidget {
  const LocalAgentDeviceOAuthDialog({super.key, required this.connection, required this.stillValid});
  final LocalAgentConnection connection;
  final bool Function() stillValid;
  @override
  State<LocalAgentDeviceOAuthDialog> createState() => _OAuthState();
}

class _OAuthState extends State<LocalAgentDeviceOAuthDialog> {
  final _device = TextEditingController();
  final _tokenUrl = TextEditingController();
  final _revoke = TextEditingController();
  final _clientId = TextEditingController();
  final _scope = TextEditingController();
  LocalAgentOAuthClient? _client;
  LocalAgentDeviceChallenge? _challenge;
  LocalAgentOAuthToken? _token;
  bool _busy = false;
  String? _status;

  bool _valid() => mounted && widget.stillValid();

  @override
  void dispose() {
    _client?.close();
    _token = null;
    _challenge = null;
    for (final controller in [_device, _tokenUrl, _revoke, _clientId, _scope]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _start() async {
    if (!_valid() || _busy) return;
    final config = LocalAgentOAuthConfig(resourceUrl: widget.connection.url,
      deviceUrl: _device.text.trim(), tokenUrl: _tokenUrl.text.trim(),
      revokeUrl: _revoke.text.trim(), clientId: _clientId.text.trim(), scope: _scope.text.trim(),);
    if (!config.isValid) {
      setState(() => _status = 'agentOAuth.invalid');
      return;
    }
    _client?.close();
    final client = LocalAgentOAuthClient(config);
    setState(() {
      _client = client;
      _busy = true;
      _challenge = null;
      _token = null;
      _status = null;
    });
    try {
      final challenge = await client.start(() => _valid() && identical(_client, client));
      if (!_valid() || !identical(_client, client)) return;
      setState(() => _challenge = challenge);
      final token = await client.poll(challenge, () => _valid() && identical(_client, client));
      if (!_valid() || !identical(_client, client)) return;
      setState(() {
        _token = token;
        _challenge = null;
        _status = 'agentOAuth.authorized';
      });
    } catch (error) {
      if (_valid() && identical(_client, client)) {
        setState(() {
          _challenge = null;
          _status = error is LocalAgentOAuthError && error.code == 'expired'
              ? 'agentOAuth.expired' : 'agentOAuth.failed';
        });
      }
    } finally {
      if (mounted && identical(_client, client)) setState(() => _busy = false);
    }
  }

  Future<void> _open() async {
    final challenge = _challenge;
    if (!_valid() || challenge == null || !DateTime.now().isBefore(challenge.expiresAt)) return;
    try {
      if (!await launchUrl(Uri.parse(challenge.verificationUrl), mode: LaunchMode.externalApplication)) {
        if (_valid()) setState(() => _status = 'agentOAuth.failed');
      }
    } catch (_) {
      if (_valid()) setState(() => _status = 'agentOAuth.failed');
    }
  }

  Future<void> _manage({required bool revoke}) async {
    final client = _client;
    final token = _token;
    if (!_valid() || _busy || client == null || token == null) return;
    if (revoke) {
      final yes = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text('agentOAuth.revoke'.tr()),
          content: Text('agentOAuth.revokeConfirm'.tr()),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context, false), child: Text('agentRunner.cancel'.tr())),
            FilledButton(onPressed: () => Navigator.pop(context, true), child: Text('agentOAuth.revoke'.tr())),
          ],
        ),
      );
      if (yes != true || !_valid() || !identical(_token, token)) return;
    }
    // A failed refresh/revoke may already have changed server state.
    // Discard the old credential instead of automatically retrying it.
    setState(() { _busy = true; _token = null; _status = null; });
    try {
      if (revoke) {
        await client.revoke(token, _valid);
        if (_valid()) setState(() => _status = 'agentOAuth.revoked');
      } else {
        final next = await client.refresh(token, _valid);
        if (_valid()) setState(() { _token = next; _status = 'agentOAuth.authorized'; });
      }
    } catch (_) {
      if (_valid()) setState(() => _status = 'agentOAuth.uncertain');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    context.watch<UserWorkspaceBloc?>();
    final valid = _valid();
    final challenge = _challenge;
    final token = _token;
    final client = _client;
    return AlertDialog(
      title: Text('agentOAuth.title'.tr()),
      content: SizedBox(width: 520, child: SingleChildScrollView(child: valid
        ? Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('agentOAuth.hint'.tr()),
          SelectableText(widget.connection.url),
          for (final (controller, key) in [
            (_device, 'agentOAuth.deviceUrl'), (_tokenUrl, 'agentOAuth.tokenUrl'),
            (_revoke, 'agentOAuth.revokeUrl'), (_clientId, 'agentOAuth.clientId'),
            (_scope, 'agentOAuth.scope'),
          ]) Padding(padding: const EdgeInsets.only(top: 8), child: TextField(
            controller: controller, enabled: !_busy && token == null,
            autocorrect: false, enableSuggestions: false,
            decoration: InputDecoration(labelText: key.tr()),
          ),),
          if (_busy) const LinearProgressIndicator(),
          if (challenge != null) ...[
            Text('agentOAuth.codeHint'.tr()),
            SelectableText(challenge.verificationUrl),
            SelectableText(challenge.userCode, style: Theme.of(context).textTheme.headlineSmall),
            OutlinedButton(onPressed: _open, child: Text('agentOAuth.open'.tr())),
          ],
          if (_status != null) Text(_status!.tr()),
          if (token != null) ...[
            Text('agentOAuth.sessionHint'.tr()),
            Wrap(spacing: 8, children: [
              OutlinedButton(onPressed: _busy || token.refreshToken == null ? null : () => _manage(revoke: false),
                child: Text('agentOAuth.refresh'.tr()),),
              OutlinedButton(onPressed: _busy || client == null || client.config.revokeUrl.isEmpty
                ? null : () => _manage(revoke: true), child: Text('agentOAuth.revoke'.tr()),),
            ],),
          ],
        ],) : Text('agentConnections.changed'.tr()),),),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text('agentRunner.cancel'.tr())),
        if (valid && token == null)
          FilledButton(onPressed: _busy ? null : _start, child: Text('agentOAuth.start'.tr())),
        if (valid && token != null)
          FilledButton(onPressed: _busy || !token.usable ? null : () {
            if (_valid() && token.usable) Navigator.pop(context, LocalAgentOAuthAccess(token.accessToken, token.expiresAt));
          }, child: Text('agentOAuth.use'.tr()),),
      ],
    );
  }
}
