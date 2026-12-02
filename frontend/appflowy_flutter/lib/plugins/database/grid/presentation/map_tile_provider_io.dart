import 'dart:io';
import 'dart:typed_data';

import 'package:appflowy/shared/appflowy_cache_manager.dart';
import 'package:appflowy/shared/custom_image_cache_manager.dart';
import 'package:flutter_cache_manager/flutter_cache_manager.dart';
import 'package:http/http.dart' as http;

const _osmTileHost = 'tile.openstreetmap.org';
const _osmUserAgent = 'AppFlowy/0.11.4 (+https://appflowy.io)';
const _defaultTileMaxAge = Duration(days: 7);

http.BaseClient createOsmTileClient() => _OsmTileCacheClient();

ICache createOsmTileCache() => _OsmTileCacheManager.instance;

class _OsmTileCacheClient extends http.BaseClient {
  _OsmTileCacheClient() : _inner = http.Client();

  final http.Client _inner;
  final Map<String, String> _entityTags = {};
  final BaseCacheManager _cache = _OsmTileCacheManager.instance;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    if (request.url.host != _osmTileHost || request.method != 'GET') {
      return _inner.send(request);
    }

    if (!request.headers.keys.any(
      (key) => key.toLowerCase() == 'user-agent',
    )) {
      request.headers['User-Agent'] = _osmUserAgent;
    }
    final url = request.url.toString();
    final cached = await _cache.getFileFromCache(url);
    final now = DateTime.now();
    if (cached != null && cached.validTill.isAfter(now)) {
      final bytes = await cached.file.readAsBytes();
      return _cachedResponse(request, bytes);
    }

    final eTag = _entityTags[url];
    if (cached != null && eTag != null) {
      request.headers['If-None-Match'] = eTag;
    }
    final response = await _inner.send(request);
    final body = await response.stream.toBytes();
    final newETag = _header(response.headers, 'etag');
    if (newETag != null) {
      _entityTags[url] = newETag;
      if (_entityTags.length > 4000) _entityTags.remove(_entityTags.keys.first);
    }

    if (response.statusCode == HttpStatus.notModified && cached != null) {
      final cachedBytes = await cached.file.readAsBytes();
      final maxAge = _responseMaxAge(response.headers, now);
      if (maxAge != null && maxAge > Duration.zero) {
        await _cache.putFile(
          url,
          cachedBytes,
          eTag: newETag ?? eTag,
          maxAge: maxAge,
          fileExtension: 'png',
        );
      }
      return _cachedResponse(request, cachedBytes, headers: response.headers);
    }

    if (response.statusCode == HttpStatus.ok) {
      final maxAge = _responseMaxAge(response.headers, now);
      if (maxAge != null && maxAge > Duration.zero) {
        await _cache.putFile(
          url,
          Uint8List.fromList(body),
          eTag: newETag,
          maxAge: maxAge,
          fileExtension: 'png',
        );
      }
    }

    return http.StreamedResponse(
      Stream<List<int>>.value(body),
      response.statusCode,
      request: request,
      headers: response.headers,
      reasonPhrase: response.reasonPhrase,
    );
  }

  http.StreamedResponse _cachedResponse(
    http.BaseRequest request,
    List<int> bytes, {
    Map<String, String> headers = const {},
  }) =>
      http.StreamedResponse(
        Stream<List<int>>.value(bytes),
        HttpStatus.ok,
        request: request,
        headers: {
          ...headers,
          'content-type': 'image/png',
          'content-length': bytes.length.toString(),
        },
      );

  Duration? _responseMaxAge(Map<String, String> headers, DateTime now) {
    final cacheControl = _header(headers, 'cache-control')?.toLowerCase();
    if (cacheControl != null) {
      final directives = cacheControl.split(',').map((part) => part.trim());
      if (directives.contains('no-store') || directives.contains('no-cache')) {
        return null;
      }
      for (final directive in directives) {
        if (!directive.startsWith('max-age=')) continue;
        final seconds = int.tryParse(directive.substring('max-age='.length));
        if (seconds == null) return _defaultTileMaxAge;
        final ageSeconds = _currentAgeSeconds(headers, now);
        return Duration(
          seconds: (seconds - ageSeconds).clamp(0, seconds).toInt(),
        );
      }
    }

    final expires = _header(headers, 'expires');
    if (expires != null) {
      try {
        final expiry = HttpDate.parse(expires);
        final responseDate = _header(headers, 'date');
        final lifetime = responseDate == null
            ? expiry.difference(now)
            : expiry.difference(HttpDate.parse(responseDate));
        return lifetime - Duration(seconds: _currentAgeSeconds(headers, now));
      } on FormatException {
        return _defaultTileMaxAge;
      }
    }
    final ageSeconds = _currentAgeSeconds(headers, now);
    return _defaultTileMaxAge - Duration(seconds: ageSeconds);
  }

  int _currentAgeSeconds(Map<String, String> headers, DateTime now) {
    final age = int.tryParse(_header(headers, 'age') ?? '') ?? 0;
    final date = _header(headers, 'date');
    if (date == null) return age;
    try {
      final responseDate = HttpDate.parse(date);
      final apparentAge = now.difference(responseDate).inSeconds;
      return age + (apparentAge > 0 ? apparentAge : 0);
    } on FormatException {
      return age;
    }
  }

  String? _header(Map<String, String> headers, String name) {
    for (final entry in headers.entries) {
      if (entry.key.toLowerCase() == name) return entry.value;
    }
    return null;
  }

  @override
  void close() => _inner.close();
}

class _OsmTileCacheManager extends CacheManager implements ICache {
  _OsmTileCacheManager._()
      : super(
          Config(
            'appflowy_osm_map_tiles',
            fileSystem: CustomIOFileSystem('appflowy_osm_map_tiles'),
            stalePeriod: const Duration(days: 30),
            maxNrOfCacheObjects: 4000,
          ),
        );

  static final _OsmTileCacheManager instance = _OsmTileCacheManager._();

  @override
  Future<int> cacheSize() async => 0;

  @override
  Future<void> clearAll() => emptyCache();
}
