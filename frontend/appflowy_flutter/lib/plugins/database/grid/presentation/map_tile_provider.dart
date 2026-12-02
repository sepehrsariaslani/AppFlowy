import 'package:appflowy/shared/appflowy_cache_manager.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:http/http.dart' as http;

import 'map_tile_provider_stub.dart'
    if (dart.library.io) 'map_tile_provider_io.dart' as platform;

TileProvider createOsmTileProvider() => NetworkTileProvider(
      headers: kIsWeb
          ? const {}
          : const {
              'User-Agent': 'AppFlowy/0.11.4 (+https://appflowy.io)',
            },
      httpClient: platform.createOsmTileClient(),
    );

ICache createOsmTileCache() => platform.createOsmTileCache();
