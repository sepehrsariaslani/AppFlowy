import 'dart:convert';

import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';

/// Version marker for the computed-property definitions stored in ViewPB.extra.
///
/// Version 0 is the legacy unmarked representation. Version 1 keeps the same
/// formula and rollup maps, so existing clients can continue reading them.
class ComputedFieldMetadata {
  ComputedFieldMetadata._();

  static const versionKey = 'databaseComputedFieldsVersion';
  static const legacyVersion = 0;
  static const currentVersion = 1;
  static const formulaFieldsKey = 'databaseFormulaFields';
  static const rollupFieldsKey = 'databaseRollupFields';

  static bool canRead(Map<dynamic, dynamic> metadata) {
    final version = metadata[versionKey];
    return version == null ||
        version == legacyVersion ||
        version == currentVersion;
  }

  /// Returns a mutable copy of a Formula or Rollup definitions map.
  ///
  /// Missing maps are valid for views that do not use computed properties.
  /// Invalid maps and unsupported versions must fail before a caller writes
  /// metadata, so a save cannot replace unreadable definitions with an empty
  /// map.
  static Map<String, dynamic> readDefinitions(
    Map<dynamic, dynamic> metadata,
    String key,
  ) {
    if (!canRead(metadata)) {
      throw const FormatException(
        'Unsupported computed database metadata version',
      );
    }

    final value = metadata[key];
    if (value == null) return <String, dynamic>{};
    if (value is! Map) {
      throw const FormatException('Invalid computed field definitions');
    }

    final definitions = <String, dynamic>{};
    for (final entry in value.entries) {
      final fieldId = entry.key;
      if (fieldId is! String || fieldId.isEmpty) {
        throw const FormatException('Invalid computed field identifier');
      }
      definitions[fieldId] = entry.value;
    }
    return definitions;
  }

  /// Parses the currently supported in-memory model without changing [value].
  static ComputedFieldDefinitions read(Object? value) {
    if (value is! Map) {
      throw const FormatException('Invalid computed database metadata');
    }

    final formulaValues = readDefinitions(value, formulaFieldsKey);
    final rollupValues = readDefinitions(value, rollupFieldsKey);
    final formulas = <String, String>{};
    for (final entry in formulaValues.entries) {
      if (entry.value is! String) {
        throw const FormatException('Invalid Formula expression');
      }
      formulas[entry.key] = entry.value as String;
    }

    final rollups = <String, RollupDefinition>{};
    for (final entry in rollupValues.entries) {
      final definition = RollupDefinition.fromJson(entry.value);
      if (definition == null) {
        throw const FormatException('Invalid Rollup definition');
      }
      rollups[entry.key] = definition;
    }
    if (formulas.keys.any(rollups.containsKey)) {
      throw const FormatException(
        'این ویژگی هم‌زمان Formula و Rollup تعریف شده است.',
      );
    }

    return ComputedFieldDefinitions._(
      formulas: Map.unmodifiable(formulas),
      rollups: Map.unmodifiable(rollups),
    );
  }

  /// Reads `ViewPB.extra` without treating unsupported or malformed metadata
  /// as an empty definition set. Callers that expose backing RichText cells
  /// must protect them when this result is unreadable.
  static ComputedFieldMetadataReadResult readViewExtra(String rawExtra) {
    try {
      final decoded = rawExtra.isEmpty
          ? <String, dynamic>{}
          : jsonDecode(rawExtra);
      return ComputedFieldMetadataReadResult._(
        definitions: read(decoded),
      );
    } catch (error) {
      return ComputedFieldMetadataReadResult._(error: error.toString());
    }
  }

  /// Extracts computed property IDs for consumers that must hide the backing
  /// RichText cells, such as read-only previews and source selectors.
  static Set<String> computedFieldIds(Object? value) {
    return ComputedFieldMetadata.read(value).fieldIds;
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

class ComputedFieldMetadataReadResult {
  const ComputedFieldMetadataReadResult._({
    this.definitions,
    this.error,
  });

  final ComputedFieldDefinitions? definitions;
  final String? error;

  bool get isReadable => definitions != null;

  /// Field IDs are not trustworthy if the schema cannot be parsed, so the
  /// caller must protect every RichText backing cell in that view.
  bool get mustProtectRichText => !isReadable;
}

/// Typed view of the existing per-view Formula/Rollup metadata contract.
///
/// This model deliberately writes back to the existing keys so legacy clients
/// keep reading the definitions while native Collab field types are unavailable.
class ComputedFieldDefinitions {
  const ComputedFieldDefinitions._({
    required this.formulas,
    required this.rollups,
  });

  final Map<String, String> formulas;
  final Map<String, RollupDefinition> rollups;

  Set<String> get fieldIds => Set.unmodifiable({
        ...formulas.keys,
        ...rollups.keys,
      });

  void writeFormula(
    Map<String, dynamic> metadata, {
    required String fieldId,
    required String expression,
  }) {
    if (fieldId.isEmpty) {
      throw const FormatException('شناسهٔ ویژگی محاسباتی خالی است.');
    }
    final current = ComputedFieldMetadata.read(metadata);
    if (current.rollups.containsKey(fieldId)) {
      throw const FormatException(
        'این ویژگی از قبل به‌عنوان Rollup تعریف شده است.',
      );
    }
    final updated = ComputedFieldMetadata.readDefinitions(
      metadata,
      ComputedFieldMetadata.formulaFieldsKey,
    )
      ..[fieldId] = expression;
    _write(metadata, ComputedFieldMetadata.formulaFieldsKey, updated);
  }

  void writeRollup(
    Map<String, dynamic> metadata, {
    required String fieldId,
    required RollupDefinition definition,
  }) {
    if (fieldId.isEmpty) {
      throw const FormatException('شناسهٔ ویژگی محاسباتی خالی است.');
    }
    final current = ComputedFieldMetadata.read(metadata);
    if (current.formulas.containsKey(fieldId)) {
      throw const FormatException(
        'این ویژگی از قبل به‌عنوان Formula تعریف شده است.',
      );
    }
    final updated = ComputedFieldMetadata.readDefinitions(
      metadata,
      ComputedFieldMetadata.rollupFieldsKey,
    );
    final existing = updated[fieldId];
    final serialized = existing is Map
        ? Map<String, dynamic>.from(existing)
        : <String, dynamic>{};
    serialized.addAll(definition.toJson());
    updated[fieldId] = serialized;
    _write(metadata, ComputedFieldMetadata.rollupFieldsKey, updated);
  }

  void _write(
    Map<String, dynamic> metadata,
    String key,
    Map<String, dynamic> definitions,
  ) {
    final updatedMetadata = Map<String, dynamic>.from(metadata)
      ..[key] = definitions;
    ComputedFieldMetadata.markCurrent(updatedMetadata);
    metadata
      ..clear()
      ..addAll(updatedMetadata);
  }
}
