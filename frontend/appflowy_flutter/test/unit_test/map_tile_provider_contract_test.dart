import 'package:appflowy/plugins/database/grid/presentation/map_tile_provider_stub.dart'
    as platform;
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

void main() {
  test('the fallback transport satisfies the actual NetworkTileProvider contract',
      () async {
    final transport = _TileTransport();
    final client = platform.createOsmTileClient(transport: transport);
    final provider = NetworkTileProvider(httpClient: client);
    addTearDown(() {
      if (!transport.closed) client.close();
    });
    final url = Uri.https('tiles.example.invalid', '/tile.png');
    final response = await client.get(url, headers: {'If-None-Match': 'cached'});

    expect(provider, isA<TileProvider>());
    expect(transport.lastRequest?.url, url);
    expect(transport.lastRequest?.headers['if-none-match'], 'cached');
    expect(response.statusCode, 200);
    expect(response.headers['content-type'], 'image/png');
    expect(response.bodyBytes, [1, 2, 3]);

    client.close();
    expect(transport.closed, isTrue);
  });
}

class _TileTransport extends http.BaseClient {
  http.BaseRequest? lastRequest;
  bool closed = false;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    lastRequest = request;
    return http.StreamedResponse(
      Stream.value([1, 2, 3]),
      200,
      request: request,
      headers: {'content-type': 'image/png'},
    );
  }

  @override
  void close() {
    closed = true;
  }
}
