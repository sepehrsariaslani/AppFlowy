import 'dart:convert';

import 'package:appflowy/plugins/database/application/formula/computed_field_migration_plan.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('ComputedFieldMigrationPlan', () {
    test('merges matching definitions and keeps exact rollback metadata', () {
      const firstExtra =
          '{"databaseFormulaFields":{"formula-id":"1 + 1"},"viewSetting":"first"}';
      const secondExtra =
          '{"databaseFormulaFields":{"formula-id":"1 + 1"},"databaseRollupFields":{"rollup-id":{"relationFieldId":"relation-id","targetFieldId":"number-id","aggregation":"sum","futureOption":{"keep":true}}},"viewSetting":"second"}';

      final plan = ComputedFieldMigrationPlan.analyze(
        databaseViewIds: const ['view-a', 'view-b'],
        views: const [
          ComputedFieldViewSnapshot(viewId: 'view-a', extraJson: firstExtra),
          ComputedFieldViewSnapshot(viewId: 'view-b', extraJson: secondExtra),
        ],
      );

      expect(plan.hasConflicts, isFalse);
      expect(plan.formulas, {'formula-id': '1 + 1'});
      expect(plan.rollups.keys.toSet(), {'rollup-id'});
      expect(
        plan.rollupMetadata['rollup-id'],
        {
          'relationFieldId': 'relation-id',
          'targetFieldId': 'number-id',
          'aggregation': 'sum',
          'futureOption': {'keep': true},
        },
      );
      expect(
        plan.rollbackSnapshots.map((snapshot) => snapshot.extraJson),
        [firstExtra, secondExtra],
      );
    });

    test('blocks partial view sets, definition conflicts and unknown formats', () {
      final partial = ComputedFieldMigrationPlan.analyze(
        databaseViewIds: const ['view-a', 'view-b'],
        views: const [
          ComputedFieldViewSnapshot(
            viewId: 'view-a',
            extraJson: '{"databaseFormulaFields":{"field-id":"1"}}',
          ),
        ],
      );
      expect(partial.hasConflicts, isTrue);
      expect(
        partial.conflicts.map((conflict) => conflict.kind),
        contains(ComputedFieldMigrationConflictKind.incompleteViewSet),
      );

      final conflicting = ComputedFieldMigrationPlan.analyze(
        databaseViewIds: const ['view-a', 'view-b'],
        views: const [
          ComputedFieldViewSnapshot(
            viewId: 'view-a',
            extraJson: '{"databaseFormulaFields":{"field-id":"1"}}',
          ),
          ComputedFieldViewSnapshot(
            viewId: 'view-b',
            extraJson: '{"databaseRollupFields":{"field-id":{"relationFieldId":"relation-id","targetFieldId":"number-id","aggregation":"sum"}}}',
          ),
        ],
      );
      expect(conflicting.hasConflicts, isTrue);
      expect(
        conflicting.conflicts.map((conflict) => conflict.kind),
        contains(ComputedFieldMigrationConflictKind.conflictingKinds),
      );

      final unreadable = ComputedFieldMigrationPlan.analyze(
        databaseViewIds: const ['view-a'],
        views: const [
          ComputedFieldViewSnapshot(
            viewId: 'view-a',
            extraJson: '{"databaseComputedFieldsVersion":2}',
          ),
        ],
      );
      expect(unreadable.hasConflicts, isTrue);
      expect(
        unreadable.conflicts.map((conflict) => conflict.kind),
        contains(ComputedFieldMigrationConflictKind.unreadableMetadata),
      );
      expect(
        unreadable.rollbackSnapshots.single.extraJson,
        '{"databaseComputedFieldsVersion":2}',
      );
    });

    test('treats unknown Rollup options as part of conflict detection', () {
      const first = {
        'relationFieldId': 'relation-id',
        'targetFieldId': 'number-id',
        'aggregation': 'sum',
        'futureOption': ['left', 'right'],
      };
      const second = {
        'relationFieldId': 'relation-id',
        'targetFieldId': 'number-id',
        'aggregation': 'sum',
        'futureOption': ['right', 'left'],
      };
      final plan = ComputedFieldMigrationPlan.analyze(
        databaseViewIds: const ['view-a', 'view-b'],
        views: [
          ComputedFieldViewSnapshot(
            viewId: 'view-a',
            extraJson: jsonEncode({
              ComputedFieldMetadata.rollupFieldsKey: {'rollup-id': first},
            }),
          ),
          ComputedFieldViewSnapshot(
            viewId: 'view-b',
            extraJson: jsonEncode({
              ComputedFieldMetadata.rollupFieldsKey: {'rollup-id': second},
            }),
          ),
        ],
      );

      expect(plan.hasConflicts, isTrue);
      expect(
        plan.conflicts.map((conflict) => conflict.kind),
        contains(ComputedFieldMigrationConflictKind.conflictingRollup),
      );
    });
  });
}
