import 'dart:convert';

import 'package:appflowy/plugins/database/domain/location.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('Location', () {
    test('normalizes an address and round trips coordinates', () {
      final location = Location.tryCreate(
        address: '  تهران  ',
        latitude: 35.6892,
        longitude: 51.3890,
      );

      expect(location, isNotNull);
      expect(location!.address, 'تهران');
      expect(location.hasCoordinates, isTrue);
      final decoded = jsonDecode(jsonEncode(location.toJson()));
      expect(Location.fromJson(decoded), location);
      expect(Location.fromJson(location.toJson()).hashCode, location.hashCode);
    });

    test('supports address-only and coordinate-only values', () {
      final addressOnly = Location.tryCreate(address: 'Tehran');
      final coordinatesOnly = Location.tryCreate(
        latitude: 0,
        longitude: 0,
      );

      expect(addressOnly?.hasCoordinates, isFalse);
      expect(Location.fromJson(addressOnly!.toJson()), addressOnly);
      expect(coordinatesOnly?.hasCoordinates, isTrue);
      expect(Location.fromJson(coordinatesOnly!.toJson()), coordinatesOnly);
    });

    test(
      'rejects empty values, unpaired coordinates, and out of range data',
      () {
        expect(Location.tryCreate(), isNull);
        expect(Location.tryCreate(address: '  '), isNull);
        expect(Location.tryCreate(address: 'Tehran', latitude: 35), isNull);
        expect(Location.tryCreate(latitude: 90.01, longitude: 0), isNull);
        expect(
          Location.tryCreate(latitude: 0, longitude: double.infinity),
          isNull,
        );
      },
    );

    test('rejects malformed serialized values', () {
      expect(() => Location.fromJson(null), throwsFormatException);
      expect(
        () => Location.fromJson({'latitude': 35.6892}),
        throwsFormatException,
      );
      expect(
        () => Location.fromJson({'address': 12}),
        throwsFormatException,
      );
      expect(
        () => Location.fromJson({'address': 'Tehran', 'longitude': 51.3890}),
        throwsFormatException,
      );
    });
  });
}
