import 'package:appflowy/shared/appflowy_cache_manager.dart';
import 'package:http/http.dart' as http;

http.BaseClient createOsmTileClient({http.Client? transport}) =>
    _TileTransportAdapter(transport ?? http.Client());

/// The conditional factory must return the BaseClient expected by flutter_map.
/// Keep the browser transport, headers, response stream, and close behavior.
class _TileTransportAdapter extends http.BaseClient {
  _TileTransportAdapter(this._transport);

  final http.Client _transport;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) =>
      _transport.send(request);

  @override
  void close() => _transport.close();
}

ICache createOsmTileCache() => _BrowserTileCache();

/// Browser-managed HTTP caches cannot be cleared by AppFlowy's cache UI.
class _BrowserTileCache implements ICache {
  @override
  Future<int> cacheSize() async => 0;

  @override
  Future<void> clearAll() async {}
}
