import 'package:http/http.dart' as http;

/// The conditional factory must return the BaseClient expected by flutter_map.
/// Keep the browser transport, headers, response stream, and close behavior.
class MapTileTransportAdapter extends http.BaseClient {
  MapTileTransportAdapter(this._transport);

  final http.Client _transport;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) =>
      _transport.send(request);

  @override
  void close() => _transport.close();
}
