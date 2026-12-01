import 'package:appflowy/plugins/database/domain/location.dart';

/// Validation for explicit coordinates embedded in common map links.
///
/// This only inspects the supplied URL string. It does not resolve a provider,
/// fetch a map, or infer a location from an address.
enum MapUrlCoordinateStatus {
  notCoordinateUrl,
  valid,
  invalid,
}

MapUrlCoordinateStatus validateMapUrlCoordinates(String value) {
  try {
    return _validateMapUrlCoordinates(value);
  } catch (_) {
    // URI query decoding can fail for invalid percent-encoded UTF-8.
    return MapUrlCoordinateStatus.invalid;
  }
}

MapUrlCoordinateStatus _validateMapUrlCoordinates(String value) {
  final normalized = value.toLowerCase().startsWith('geo:')
      ? value
      : (value.contains('://') ? value : 'https://$value');
  final uri = Uri.tryParse(normalized);
  if (uri == null) return MapUrlCoordinateStatus.notCoordinateUrl;

  if (uri.scheme.toLowerCase() == 'geo') {
    final coordinate = _validatePair(uri.path);
    return coordinate ?? MapUrlCoordinateStatus.invalid;
  }

  final host = uri.host.toLowerCase();
  final isOpenStreetMap = host == 'openstreetmap.org' ||
      host == 'www.openstreetmap.org' ||
      host == 'osm.org';
  final isGoogleMaps = host == 'maps.google.com' ||
      ((host == 'google.com' || host == 'www.google.com') &&
          uri.path.toLowerCase().startsWith('/maps'));

  if (isOpenStreetMap) {
    final hasLatitude = uri.queryParameters.containsKey('mlat');
    final hasLongitude = uri.queryParameters.containsKey('mlon');
    if (!hasLatitude && !hasLongitude) {
      return MapUrlCoordinateStatus.notCoordinateUrl;
    }
    if (!hasLatitude || !hasLongitude) return MapUrlCoordinateStatus.invalid;
    return _validateValues(
          uri.queryParameters['mlat'],
          uri.queryParameters['mlon'],
        ) ??
        MapUrlCoordinateStatus.invalid;
  }

  if (!isGoogleMaps) return MapUrlCoordinateStatus.notCoordinateUrl;

  final pathMatch = RegExp(
    r'@([-+]?\d+(?:\.\d+)?),([-+]?\d+(?:\.\d+)?)(?:,|/|$)',
  ).firstMatch(uri.path);
  if (pathMatch != null) {
    return _validateValues(pathMatch.group(1), pathMatch.group(2))!;
  }

  for (final key in const ['q', 'query', 'll', 'center', 'destination']) {
    final queryValue = uri.queryParameters[key];
    if (queryValue == null) continue;
    final status = _validatePair(queryValue);
    if (status != null) return status;
  }

  return MapUrlCoordinateStatus.notCoordinateUrl;
}

MapUrlCoordinateStatus? _validatePair(String value) {
  final match = RegExp(
    r'^\s*([-+]?\d+(?:\.\d+)?)\s*,\s*([-+]?\d+(?:\.\d+)?)\s*$',
  ).firstMatch(value);
  if (match == null) return null;
  return _validateValues(match.group(1), match.group(2));
}

MapUrlCoordinateStatus? _validateValues(
  String? latitude,
  String? longitude,
) {
  final lat = double.tryParse(latitude ?? '');
  final lon = double.tryParse(longitude ?? '');
  if (lat == null || lon == null) {
    return MapUrlCoordinateStatus.invalid;
  }
  return Location.tryCreate(latitude: lat, longitude: lon) != null
      ? MapUrlCoordinateStatus.valid
      : MapUrlCoordinateStatus.invalid;
}
