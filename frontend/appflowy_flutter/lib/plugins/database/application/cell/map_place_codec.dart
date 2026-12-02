import 'package:appflowy/plugins/database/application/cell/map_url_coordinates.dart';
import 'package:appflowy/plugins/database/domain/location.dart';

/// Stores a Place in the existing URL cell wire format.
///
/// This keeps the Collab schema unchanged: older clients still see a valid
/// OpenStreetMap URL, while the Map view can read its address and coordinates.
String encodeMapPlace(Location location, {int zoom = 16}) {
  if (location.hasCoordinates) {
    final latitude = location.latitude!;
    final longitude = location.longitude!;
    final queryParameters = <String, String>{
      'mlat': _coordinate(latitude),
      'mlon': _coordinate(longitude),
      if (location.address != null) 'query': location.address!,
    };
    return Uri.https(
      'www.openstreetmap.org',
      '/',
      queryParameters,
    )
        .replace(
          fragment:
              'map/$zoom/${_coordinate(latitude)}/${_coordinate(longitude)}',
        )
        .toString();
  }

  return Uri.https(
    'www.openstreetmap.org',
    '/search',
    {'query': location.address!},
  ).toString();
}

/// Reads Places encoded by [encodeMapPlace] and supported explicit map URLs.
/// Address-only places are retained but are not assigned invented coordinates.
Location? decodeMapPlace(String value) {
  final normalized = value.trim();
  if (normalized.isEmpty) return null;

  final parsedLocation = parseMapUrlLocation(normalized);
  if (parsedLocation.status == MapUrlCoordinateStatus.invalid) return null;

  final uri = Uri.tryParse(
    normalized.toLowerCase().startsWith('geo:')
        ? normalized
        : (normalized.contains('://') ? normalized : 'https://$normalized'),
  );
  if (uri == null) return null;

  final host = uri.host.toLowerCase();
  final isOpenStreetMap = host == 'openstreetmap.org' ||
      host == 'www.openstreetmap.org' ||
      host == 'osm.org';
  final isGoogleMaps = host == 'maps.google.com' ||
      ((host == 'google.com' || host == 'www.google.com') &&
          uri.path.toLowerCase().startsWith('/maps'));
  final isGeo = uri.scheme.toLowerCase() == 'geo';
  if (!isOpenStreetMap && !isGoogleMaps && !isGeo) return null;

  String? address;
  try {
    final parameters = uri.queryParameters;
    for (final key in const ['query', 'q']) {
      final candidate = parameters[key]?.trim();
      if (candidate != null && candidate.isNotEmpty) {
        address = candidate;
        break;
      }
    }
  } on FormatException {
    return null;
  }

  final location = parsedLocation.location;
  if (location != null) {
    return Location.tryCreate(
      address: address,
      latitude: location.latitude,
      longitude: location.longitude,
    );
  }

  return Location.tryCreate(address: address);
}

String _coordinate(double value) => value
    .toStringAsFixed(7)
    .replaceFirst(RegExp(r'0+$'), '')
    .replaceFirst(RegExp(r'\.$'), '');
