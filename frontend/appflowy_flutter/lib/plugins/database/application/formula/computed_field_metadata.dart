/// Version marker for the computed-property definitions stored in ViewPB.extra.
///
/// Version 0 is the legacy unmarked representation. Version 1 keeps the same
/// formula and rollup maps, so existing clients can continue reading them.
class ComputedFieldMetadata {
  ComputedFieldMetadata._();

  static const versionKey = 'databaseComputedFieldsVersion';
  static const legacyVersion = 0;
  static const currentVersion = 1;

  static bool canRead(Map<dynamic, dynamic> metadata) {
    final version = metadata[versionKey];
    return version == null ||
        version == legacyVersion ||
        version == currentVersion;
  }

  /// Marks a metadata map written by this implementation without changing any
  /// existing formula, rollup, or unrelated view metadata entries.
  static void markCurrent(Map<String, dynamic> metadata) {
    if (!canRead(metadata)) {
      throw const FormatException(
        'Unsupported computed database property metadata version',
      );
    }
    metadata[versionKey] = currentVersion;
  }
}
