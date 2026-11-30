import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('ComputedFieldMetadata', () {
    test('reads unmarked and legacy version zero definitions', () {
      expect(ComputedFieldMetadata.canRead({}), isTrue);
      expect(
        ComputedFieldMetadata.canRead({
          ComputedFieldMetadata.versionKey: ComputedFieldMetadata.legacyVersion,
        }),
        isTrue,
      );
    });

    test('marks current format without replacing stored definitions', () {
      final metadata = <String, dynamic>{
        'databaseFormulaFields': {'formula-id': 'prop("number-id") + 1'},
        'databaseRollupFields': {
          'rollup-id': {'relationFieldId': 'relation-id'},
        },
        'unrelatedViewSetting': true,
      };

      ComputedFieldMetadata.markCurrent(metadata);

      expect(
        metadata[ComputedFieldMetadata.versionKey],
        ComputedFieldMetadata.currentVersion,
      );
      expect(ComputedFieldMetadata.canRead(metadata), isTrue);
      final formulas = Map<String, dynamic>.from(
        metadata['databaseFormulaFields'] as Map,
      );
      final rollups = Map<String, dynamic>.from(
        metadata['databaseRollupFields'] as Map,
      );
      expect(formulas['formula-id'], 'prop("number-id") + 1');
      expect(rollups.containsKey('rollup-id'), isTrue);
      expect(metadata['unrelatedViewSetting'], isTrue);
    });

    test('rejects unknown metadata versions without changing them', () {
      final metadata = <String, dynamic>{
        ComputedFieldMetadata.versionKey: 2,
        'databaseFormulaFields': {'formula-id': 'future syntax'},
      };

      expect(ComputedFieldMetadata.canRead(metadata), isFalse);
      expect(
        () => ComputedFieldMetadata.markCurrent(metadata),
        throwsFormatException,
      );
      expect(metadata[ComputedFieldMetadata.versionKey], 2);
      final formulas = Map<String, dynamic>.from(
        metadata['databaseFormulaFields'] as Map,
      );
      expect(
        formulas['formula-id'],
        'future syntax',
      );
    });
  });
}
