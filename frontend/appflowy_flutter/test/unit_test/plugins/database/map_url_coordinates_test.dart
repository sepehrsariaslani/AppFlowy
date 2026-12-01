import 'package:appflowy/plugins/database/application/cell/map_url_coordinates.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('validateMapUrlCoordinates', () {
    test('accepts inclusive coordinate bounds in map query and path links', () {
      expect(
        validateMapUrlCoordinates(
          'https://www.google.com/maps/search/?api=1&query=90,-180',
        ),
        MapUrlCoordinateStatus.valid,
      );
      expect(
        validateMapUrlCoordinates(
          'https://maps.google.com/maps/@-90,180,4z',
        ),
        MapUrlCoordinateStatus.valid,
      );
    });

    test('rejects out of range Google Maps coordinates', () {
      expect(
        validateMapUrlCoordinates(
          'https://www.google.com/maps/search/?query=90.001,0',
        ),
        MapUrlCoordinateStatus.invalid,
      );
      expect(
        validateMapUrlCoordinates(
          'https://maps.google.com/maps/@0,-180.001,4z',
        ),
        MapUrlCoordinateStatus.invalid,
      );
    });

    test('validates paired OpenStreetMap query coordinates', () {
      expect(
        validateMapUrlCoordinates(
          'https://www.openstreetmap.org/?mlat=35.6892&mlon=51.3890',
        ),
        MapUrlCoordinateStatus.valid,
      );
      expect(
        validateMapUrlCoordinates(
          'https://osm.org/?mlat=35.6892',
        ),
        MapUrlCoordinateStatus.invalid,
      );
    });

    test('validates geo URIs without resolving or fetching them', () {
      expect(
        validateMapUrlCoordinates('geo:37.7749,-122.4194'),
        MapUrlCoordinateStatus.valid,
      );
      expect(
        validateMapUrlCoordinates('geo:91,0'),
        MapUrlCoordinateStatus.invalid,
      );
    });

    test('leaves addresses and non-map URLs unchanged', () {
      expect(
        validateMapUrlCoordinates(
          'https://www.google.com/maps/search/?query=Toronto,Canada',
        ),
        MapUrlCoordinateStatus.notCoordinateUrl,
      );
      expect(
        validateMapUrlCoordinates('https://example.com/?q=91,181'),
        MapUrlCoordinateStatus.notCoordinateUrl,
      );
      expect(
        validateMapUrlCoordinates('https://www.openstreetmap.org/'),
        MapUrlCoordinateStatus.notCoordinateUrl,
      );
    });

    test('fails closed on malformed percent encoded UTF-8 query values', () {
      expect(
        validateMapUrlCoordinates(
          'https://maps.google.com/maps/search/?query=%C3%28',
        ),
        MapUrlCoordinateStatus.invalid,
      );
      expect(
        validateMapUrlCoordinates(
          'https://www.openstreetmap.org/?mlat=%C3%28&mlon=51.3890',
        ),
        MapUrlCoordinateStatus.invalid,
      );
    });
  });
}
