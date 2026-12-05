import 'package:appflowy/shared/appflowy_cache_manager.dart';
import 'package:http/http.dart' as http;

import 'map_tile_transport_adapter.dart';

http.BaseClient createOsmTileClient() => MapTileTransportAdapter(http.Client());

ICache createOsmTileCache() => _BrowserTileCache();

/// Browser-managed HTTP caches cannot be cleared by AppFlowy's cache UI.
class _BrowserTileCache implements ICache {
  @override
  Future<int> cacheSize() async => 0;

  @override
  Future<void> clearAll() async {}
}
