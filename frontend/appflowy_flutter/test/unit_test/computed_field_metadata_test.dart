import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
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

    test('extracts Formula and Rollup IDs from legacy and current metadata', () {
      final definitions = <String, dynamic>{
        ComputedFieldMetadata.formulaFieldsKey: {'formula-id': '1 + 1'},
        ComputedFieldMetadata.rollupFieldsKey: {
          'rollup-id': {
            'relationFieldId': 'relation-id',
            'targetFieldId': 'target-id',
            'aggregation': 'sum',
            'futureOption': {'display': 'compact'},
          },
        },
      };

      expect(
        ComputedFieldMetadata.computedFieldIds(definitions),
        {'formula-id', 'rollup-id'},
      );
      expect(
        ComputedFieldMetadata.computedFieldIds({
          ...definitions,
          ComputedFieldMetadata.versionKey:
              ComputedFieldMetadata.currentVersion,
        }),
        {'formula-id', 'rollup-id'},
      );
    });

    test(
      'reads and writes typed definitions without losing view settings',
      () {
        final metadata = <String, dynamic>{
          ComputedFieldMetadata.formulaFieldsKey: {'formula-id': '1 + 1'},
          ComputedFieldMetadata.rollupFieldsKey: {
            'rollup-id': {
              'relationFieldId': 'relation-id',
              'targetFieldId': 'target-id',
              'aggregation': 'sum',
              'futureOption': {'display': 'compact'},
            },
          },
          'unrelatedViewSetting': true,
        };
        final definitions = ComputedFieldMetadata.read(metadata);

        expect(definitions.formulas['formula-id'], '1 + 1');
        expect(
          definitions.rollups['rollup-id']?.aggregation,
          RollupAggregation.sum,
        );
        expect(definitions.fieldIds, {'formula-id', 'rollup-id'});

        definitions.writeFormula(
          metadata,
          fieldId: 'formula-id',
          expression: '2 + 2',
        );

        expect(metadata[ComputedFieldMetadata.versionKey], 1);
        final storedFormulas = Map<String, dynamic>.from(
          metadata[ComputedFieldMetadata.formulaFieldsKey] as Map,
        );
        expect(storedFormulas['formula-id'], '2 + 2');
        expect(metadata['unrelatedViewSetting'], isTrue);
        definitions.writeRollup(
          metadata,
          fieldId: 'rollup-id',
          definition: RollupDefinition(
            relationFieldId: 'relation-id',
            targetFieldId: 'target-id',
            aggregation: RollupAggregation.average,
          ),
        );
        final storedRollups = Map<String, dynamic>.from(
          metadata[ComputedFieldMetadata.rollupFieldsKey] as Map,
        );
        final storedRollup = Map<String, dynamic>.from(
          storedRollups['rollup-id'] as Map,
        );
        expect(storedRollup['aggregation'], 'average');
        expect(storedRollup['futureOption'], {'display': 'compact'});
        expect(
          () => definitions.writeFormula(
            metadata,
            fieldId: 'rollup-id',
            expression: '3 + 3',
          ),
          throwsFormatException,
        );
        expect(
          () => definitions.writeRollup(
            metadata,
            fieldId: 'formula-id',
            definition: definitions.rollups['rollup-id']!,
          ),
          throwsFormatException,
        );
        expect(
          () => definitions.writeFormula(
            metadata,
            fieldId: '',
            expression: '3 + 3',
          ),
          throwsFormatException,
        );

        final unsupported = <String, dynamic>{
          ComputedFieldMetadata.versionKey: 2,
          ComputedFieldMetadata.formulaFieldsKey: {'formula-id': 'preserve'},
        };
        expect(
          () => definitions.writeFormula(
            unsupported,
            fieldId: 'formula-id',
            expression: 'overwrite',
          ),
          throwsFormatException,
        );
        expect(unsupported[ComputedFieldMetadata.versionKey], 2);
        final preservedFormulas = Map<String, dynamic>.from(
          unsupported[ComputedFieldMetadata.formulaFieldsKey] as Map,
        );
        expect(
          preservedFormulas['formula-id'],
          'preserve',
        );
      },
    );

    test('rejects definition values outside the typed contract', () {
      expect(
        () => ComputedFieldMetadata.read({
          ComputedFieldMetadata.formulaFieldsKey: {'formula-id': 42},
        }),
        throwsFormatException,
      );
      expect(
        () => ComputedFieldMetadata.read({
          ComputedFieldMetadata.rollupFieldsKey: {'rollup-id': 'invalid'},
        }),
        throwsFormatException,
      );
      expect(
        () => ComputedFieldMetadata.read({
          ComputedFieldMetadata.formulaFieldsKey: {'same-id': '1 + 1'},
          ComputedFieldMetadata.rollupFieldsKey: {
            'same-id': {
              'relationFieldId': 'relation-id',
              'targetFieldId': 'target-id',
              'aggregation': 'sum',
            },
          },
        }),
        throwsFormatException,
      );
    });

    test('copies definitions and rejects malformed maps or field IDs', () {
      final metadata = <String, dynamic>{
        ComputedFieldMetadata.formulaFieldsKey: {'formula-id': '1 + 1'},
      };

      final copy = ComputedFieldMetadata.readDefinitions(
        metadata,
        ComputedFieldMetadata.formulaFieldsKey,
      );
      copy['other-id'] = '2 + 2';

      expect(
        metadata[ComputedFieldMetadata.formulaFieldsKey],
        {'formula-id': '1 + 1'},
      );
      expect(
        () => ComputedFieldMetadata.readDefinitions(
          {
            ComputedFieldMetadata.formulaFieldsKey: 'not-a-definition-map',
          },
          ComputedFieldMetadata.formulaFieldsKey,
        ),
        throwsFormatException,
      );
      expect(
        () => ComputedFieldMetadata.readDefinitions(
          {
            ComputedFieldMetadata.formulaFieldsKey: {1: '1 + 1'},
          },
          ComputedFieldMetadata.formulaFieldsKey,
        ),
        throwsFormatException,
      );
      expect(
        () => ComputedFieldMetadata.readDefinitions(
          {
            ComputedFieldMetadata.versionKey: 2,
            ComputedFieldMetadata.formulaFieldsKey: {'formula-id': 'future'},
          },
          ComputedFieldMetadata.formulaFieldsKey,
        ),
        throwsFormatException,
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

    test('refuses to project IDs from unknown or malformed metadata', () {
      expect(
        () => ComputedFieldMetadata.computedFieldIds({
          ComputedFieldMetadata.versionKey: 2,
          ComputedFieldMetadata.formulaFieldsKey: {'formula-id': 'future syntax'},
        }),
        throwsFormatException,
      );
      expect(
        () => ComputedFieldMetadata.computedFieldIds({
          ComputedFieldMetadata.formulaFieldsKey: 'not-a-definition-map',
        }),
        throwsFormatException,
      );
    });

    test('requests a fail-closed read-only fallback for unreadable metadata', () {
      final valid = ComputedFieldMetadata.readViewExtra(
        '{"databaseFormulaFields":{"formula-id":"1 + 1"}}',
      );
      expect(valid.isReadable, isTrue);
      expect(valid.mustProtectRichText, isFalse);

      for (final rawExtra in [
        '{"databaseComputedFieldsVersion":2}',
        '{"databaseFormulaFields":{"formula-id":42}}',
        '{"databaseRollupFields":{"rollup-id":"invalid"}}',
        'not-json',
        '[]',
      ]) {
        final unreadable = ComputedFieldMetadata.readViewExtra(rawExtra);
        expect(unreadable.isReadable, isFalse, reason: rawExtra);
        expect(unreadable.mustProtectRichText, isTrue, reason: rawExtra);
        expect(unreadable.error, isNotNull, reason: rawExtra);
      }
    });
  });
}
