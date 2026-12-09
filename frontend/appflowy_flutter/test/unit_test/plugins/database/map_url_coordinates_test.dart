import 'package:appflowy/plugins/database/application/cell/map_url_coordinates.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('map URL location parsing', () {
    test('accepts inclusive coordinate bounds in map query and path links', () {
      final queryResult = parseMapUrlLocation(
        'https://www.google.com/maps/search/?api=1&query=90,-180',
      );
      expect(queryResult.status, MapUrlCoordinateStatus.valid);
      expect(queryResult.location?.latitude, 90);
      expect(queryResult.location?.longitude, -180);
      expect(queryResult.location?.address, isNull);
      expect(
        validateMapUrlCoordinates(
          'https://maps.google.com/maps/@-90,180,4z',
        ),
        MapUrlCoordinateStatus.valid,
      );
    });

    test('rejects out of range Google Maps coordinates', () {
      final result = parseMapUrlLocation(
        'https://www.google.com/maps/search/?query=90.001,0',
      );
      expect(
        result.status,
        MapUrlCoordinateStatus.invalid,
      );
      expect(result.location, isNull);
      expect(
        validateMapUrlCoordinates(
          'https://maps.google.com/maps/@0,-180.001,4z',
        ),
        MapUrlCoordinateStatus.invalid,
      );
    });

    test('validates paired OpenStreetMap query coordinates', () {
      final result = parseMapUrlLocation(
        'https://www.openstreetmap.org/?mlat=35.6892&mlon=51.3890',
      );
      expect(result.status, MapUrlCoordinateStatus.valid);
      expect(result.location?.latitude, 35.6892);
      expect(result.location?.longitude, 51.3890);
      expect(
        validateMapUrlCoordinates(
          'https://osm.org/?mlat=35.6892',
        ),
        MapUrlCoordinateStatus.invalid,
      );
    });

    test('validates geo URIs without resolving or fetching them', () {
      final result = parseMapUrlLocation('geo:37.7749,-122.4194');
      expect(result.status, MapUrlCoordinateStatus.valid);
      expect(result.location?.latitude, 37.7749);
      expect(result.location?.longitude, -122.4194);
      expect(
        validateMapUrlCoordinates('geo:91,0'),
        MapUrlCoordinateStatus.invalid,
      );
    });

    test('leaves addresses and non-map URLs unchanged', () {
      final addressResult = parseMapUrlLocation(
        'https://www.google.com/maps/search/?query=Toronto,Canada',
      );
      expect(addressResult.status, MapUrlCoordinateStatus.notCoordinateUrl);
      expect(addressResult.location, isNull);
      expect(
        validateMapUrlCoordinates('https://example.com/?q=91,181'),
        MapUrlCoordinateStatus.notCoordinateUrl,
      );
      expect(
        validateMapUrlCoordinates('https://www.openstreetmap.org/'),
        MapUrlCoordinateStatus.notCoordinateUrl,
      );
    });

    test('rejects invalid UTF-8 in supported map query parameters', () {
      for (final url in [
        'https://www.google.com/maps/search/?query=%FF',
        'https://www.openstreetmap.org/?mlat=%FF&mlon=0',
        'https://maps.google.com/maps/search/?query=%C3%28',
        'https://www.openstreetmap.org/?mlat=%C3%28&mlon=51',
      ]) {
        expect(parseMapUrlLocation(url).status, MapUrlCoordinateStatus.invalid);
        expect(validateMapUrlCoordinates(url), MapUrlCoordinateStatus.invalid);
      }
      expect(
        parseMapUrlLocation('https://example.com/?q=%FF').status,
        MapUrlCoordinateStatus.notCoordinateUrl,
      );
    });
  });
}
