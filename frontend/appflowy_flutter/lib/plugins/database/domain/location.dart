/// A validated, client-side location value.
///
/// This value can carry a user-supplied address, coordinates, or both. It is
/// not a database field and does not resolve addresses or contact a provider.
class Location {
  const Location._({
    this.address,
    this.latitude,
    this.longitude,
  });

  static Location? tryCreate({
    String? address,
    double? latitude,
    double? longitude,
  }) {
    final normalizedAddress = address?.trim();
    final hasLatitude = latitude != null;
    final hasLongitude = longitude != null;

    if (hasLatitude != hasLongitude) return null;
    if (latitude != null &&
        (!latitude.isFinite || latitude < -90 || latitude > 90)) {
      return null;
    }
    if (longitude != null &&
        (!longitude.isFinite || longitude < -180 || longitude > 180)) {
      return null;
    }

    final normalized = normalizedAddress?.isNotEmpty == true
        ? normalizedAddress
        : null;
    if (normalized == null && latitude == null) return null;

    return Location._(
      address: normalized,
      latitude: latitude,
      longitude: longitude,
    );
  }

  factory Location.fromJson(Object? raw) {
    if (raw is! Map) {
      throw const FormatException('Location must be a JSON object.');
    }

    final rawAddress = raw['address'];
    final rawLatitude = raw['latitude'];
    final rawLongitude = raw['longitude'];
    if ((rawAddress != null && rawAddress is! String) ||
        (rawLatitude != null && rawLatitude is! num) ||
        (rawLongitude != null && rawLongitude is! num)) {
      throw const FormatException(
        'Location contains a value of the wrong type.',
      );
    }

    final location = Location.tryCreate(
      address: rawAddress as String?,
      latitude: (rawLatitude as num?)?.toDouble(),
      longitude: (rawLongitude as num?)?.toDouble(),
    );
    if (location == null) {
      throw const FormatException('Location has invalid or incomplete values.');
    }
    return location;
  }

  final String? address;
  final double? latitude;
  final double? longitude;

  bool get hasCoordinates => latitude != null && longitude != null;

  Map<String, Object?> toJson() => {
        if (address != null) 'address': address,
        if (latitude != null) 'latitude': latitude,
        if (longitude != null) 'longitude': longitude,
      };

  @override
  bool operator ==(Object other) =>
      other is Location &&
      other.address == address &&
      other.latitude == latitude &&
      other.longitude == longitude;

  @override
  int get hashCode => Object.hash(address, latitude, longitude);
}
