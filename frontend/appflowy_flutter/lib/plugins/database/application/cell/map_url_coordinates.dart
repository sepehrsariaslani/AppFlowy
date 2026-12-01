import 'package:appflowy/plugins/database/domain/location.dart';

/// Validation status for coordinate-bearing map URLs.
enum MapUrlCoordinateStatus {
  notCoordinateUrl,
  valid,
  invalid,
}

/// Result of inspecting a map URL for explicit, usable coordinates.
///
/// [location] is present only when [status] is [MapUrlCoordinateStatus.valid].
/// Address-only links remain unparsed because this model does not geocode.
class MapUrlLocationResult {
  const MapUrlLocationResult._(this.status, this.location);

  static const notCoordinateUrl = MapUrlLocationResult._(
    MapUrlCoordinateStatus.notCoordinateUrl,
    null,
  );
  static const invalid = MapUrlLocationResult._(
    MapUrlCoordinateStatus.invalid,
    null,
  );

  static MapUrlLocationResult valid(Location location) =>
      MapUrlLocationResult._(MapUrlCoordinateStatus.valid, location);

  final MapUrlCoordinateStatus status;
  final Location? location;
}

/// Parses explicit coordinates from supported map URL formats without fetching
/// a map or resolving an address.
MapUrlLocationResult parseMapUrlLocation(String value) {
  final normalized = value.toLowerCase().startsWith('geo:')
      ? value
      : (value.contains('://') ? value : 'https://$value');
  final uri = Uri.tryParse(normalized);
  if (uri == null) return MapUrlLocationResult.notCoordinateUrl;

  if (uri.scheme.toLowerCase() == 'geo') {
    return _parsePair(uri.path) ?? MapUrlLocationResult.invalid;
  }

  final host = uri.host.toLowerCase();
  final isOpenStreetMap = host == 'openstreetmap.org' ||
      host == 'www.openstreetmap.org' ||
      host == 'osm.org';
  final isGoogleMaps = host == 'maps.google.com' ||
      ((host == 'google.com' || host == 'www.google.com') &&
          uri.path.toLowerCase().startsWith('/maps'));

  if (isOpenStreetMap) {
    try {
      final parameters = uri.queryParameters;
      final hasLatitude = parameters.containsKey('mlat');
      final hasLongitude = parameters.containsKey('mlon');
      if (!hasLatitude && !hasLongitude) {
        return MapUrlLocationResult.notCoordinateUrl;
      }
      if (!hasLatitude || !hasLongitude) return MapUrlLocationResult.invalid;
      return _parseValues(parameters['mlat'], parameters['mlon']);
    } on FormatException {
      return MapUrlLocationResult.invalid;
    }
  }

  if (!isGoogleMaps) return MapUrlLocationResult.notCoordinateUrl;

  final pathMatch = RegExp(
    r'@([-+]?\d+(?:\.\d+)?),([-+]?\d+(?:\.\d+)?)(?:,|/|$)',
  ).firstMatch(uri.path);
  if (pathMatch != null) {
    return _parseValues(pathMatch.group(1), pathMatch.group(2));
  }

  try {
    final parameters = uri.queryParameters;
    for (final key in const ['q', 'query', 'll', 'center', 'destination']) {
      final queryValue = parameters[key];
      if (queryValue == null) continue;
      final result = _parsePair(queryValue);
      if (result != null) return result;
    }
  } on FormatException {
    return MapUrlLocationResult.invalid;
  }

  return MapUrlLocationResult.notCoordinateUrl;
}

/// Retains the validation API used by URL cells.
MapUrlCoordinateStatus validateMapUrlCoordinates(String value) =>
    parseMapUrlLocation(value).status;

MapUrlLocationResult? _parsePair(String value) {
  final match = RegExp(
    r'^\s*([-+]?\d+(?:\.\d+)?)\s*,\s*([-+]?\d+(?:\.\d+)?)\s*$',
  ).firstMatch(value);
  if (match == null) return null;
  return _parseValues(match.group(1), match.group(2));
}

MapUrlLocationResult _parseValues(
  String? latitude,
  String? longitude,
) {
  final lat = double.tryParse(latitude ?? '');
  final lon = double.tryParse(longitude ?? '');
  if (lat == null || lon == null) return MapUrlLocationResult.invalid;

  final location = Location.tryCreate(latitude: lat, longitude: lon);
  return location == null
      ? MapUrlLocationResult.invalid
      : MapUrlLocationResult.valid(location);
}
