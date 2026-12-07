import 'dart:convert';

import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:collection/collection.dart';

/// A read-only view snapshot for preparing a future database-level migration.
class ComputedFieldViewSnapshot {
  const ComputedFieldViewSnapshot({
    required this.viewId,
    required this.extraJson,
  });

  final String viewId;
  final String extraJson;
}

/// Exact metadata needed to restore one view's `ViewPB.extra`.
class ComputedFieldRollbackSnapshot {
  const ComputedFieldRollbackSnapshot({
    required this.viewId,
    required this.extraJson,
  });

  final String viewId;
  final String extraJson;
}

enum ComputedFieldMigrationConflictKind {
  incompleteViewSet,
  emptyViewSet,
  emptyViewId,
  duplicateViewId,
  unexpectedView,
  unreadableMetadata,
  conflictingFormula,
  conflictingRollup,
  conflictingKinds,
}

class ComputedFieldMigrationConflict {
  const ComputedFieldMigrationConflict({
    required this.kind,
    required this.viewIds,
    this.fieldId,
    this.details,
  });

  final ComputedFieldMigrationConflictKind kind;
  final String? fieldId;
  final List<String> viewIds;
  final String? details;
}

/// Read-only merge analysis and metadata rollback snapshot.
///
/// The caller must provide the complete database view ID set. This analyzer
/// never changes field types, `ViewPB.extra`, or cell contents. Its snapshots
/// cover metadata only; they are not enough to roll back a future cell-data
/// migration.
class ComputedFieldMigrationPlan {
  ComputedFieldMigrationPlan._({
    required this.formulas,
    required this.rollups,
    required this.rollupMetadata,
    required this.backingFieldIds,
    required this.rollbackSnapshots,
    required this.conflicts,
  });

  final Map<String, String> formulas;
  final Map<String, RollupDefinition> rollups;

  /// Complete Rollup JSON values, including options unknown to this client.
  final Map<String, Object?> rollupMetadata;
  final Set<String> backingFieldIds;
  final List<ComputedFieldRollbackSnapshot> rollbackSnapshots;
  final List<ComputedFieldMigrationConflict> conflicts;

  bool get hasConflicts => conflicts.isNotEmpty;

  static ComputedFieldMigrationPlan analyze({
    required Iterable<String> databaseViewIds,
    required Iterable<ComputedFieldViewSnapshot> views,
  }) {
    final snapshots = <ComputedFieldRollbackSnapshot>[];
    final conflicts = <ComputedFieldMigrationConflict>[];
    final formulas = <String, String>{};
    final formulaViews = <String, List<String>>{};
    final rollups = <String, RollupDefinition>{};
    final rawRollups = <String, Object?>{};
    final rollupViews = <String, List<String>>{};
    final backingFieldIds = <String>{};
    final expectedIds = databaseViewIds.toList(growable: false);
    final expectedSet = expectedIds.toSet();
    final seenViewIds = <String>{};

    if (expectedIds.isEmpty) {
      conflicts.add(
        const ComputedFieldMigrationConflict(
          kind: ComputedFieldMigrationConflictKind.emptyViewSet,
          viewIds: [],
        ),
      );
    }
    if (expectedIds.any((id) => id.isEmpty)) {
      conflicts.add(
        const ComputedFieldMigrationConflict(
          kind: ComputedFieldMigrationConflictKind.emptyViewId,
          viewIds: [''],
        ),
      );
    }
    if (expectedSet.length != expectedIds.length) {
      conflicts.add(ComputedFieldMigrationConflict(
        kind: ComputedFieldMigrationConflictKind.duplicateViewId,
        viewIds: _duplicates(expectedIds),
      ),);
    }

    final suppliedViews = views.toList(growable: false);
    for (final view in suppliedViews) {
      snapshots.add(ComputedFieldRollbackSnapshot(
        viewId: view.viewId,
        extraJson: view.extraJson,
      ),);

      if (view.viewId.isEmpty) {
        conflicts.add(
          const ComputedFieldMigrationConflict(
            kind: ComputedFieldMigrationConflictKind.emptyViewId,
            viewIds: [''],
          ),
        );
        continue;
      }
      if (!seenViewIds.add(view.viewId)) {
        conflicts.add(ComputedFieldMigrationConflict(
          kind: ComputedFieldMigrationConflictKind.duplicateViewId,
          viewIds: [view.viewId],
        ),);
        continue;
      }
      if (!expectedSet.contains(view.viewId)) {
        conflicts.add(ComputedFieldMigrationConflict(
          kind: ComputedFieldMigrationConflictKind.unexpectedView,
          viewIds: [view.viewId],
        ),);
        continue;
      }

      late final ComputedFieldDefinitions definitions;
      late final Map<String, dynamic> rawRollupDefinitions;
      try {
        final decoded = view.extraJson.isEmpty
            ? <String, dynamic>{}
            : jsonDecode(view.extraJson);
        definitions = ComputedFieldMetadata.read(decoded);
        rawRollupDefinitions = ComputedFieldMetadata.readDefinitions(
          decoded as Map,
          ComputedFieldMetadata.rollupFieldsKey,
        );
      } catch (error) {
        conflicts.add(ComputedFieldMigrationConflict(
          kind: ComputedFieldMigrationConflictKind.unreadableMetadata,
          viewIds: [view.viewId],
          details: error.toString(),
        ),);
        continue;
      }

      for (final entry in definitions.formulas.entries) {
        final fieldId = entry.key;
        backingFieldIds.add(fieldId);
        if (rollups.containsKey(fieldId)) {
          conflicts.add(ComputedFieldMigrationConflict(
            kind: ComputedFieldMigrationConflictKind.conflictingKinds,
            fieldId: fieldId,
            viewIds: [...rollupViews[fieldId]!, view.viewId],
          ),);
        }
        if (formulas.containsKey(fieldId) &&
            formulas[fieldId] != entry.value) {
          conflicts.add(ComputedFieldMigrationConflict(
            kind: ComputedFieldMigrationConflictKind.conflictingFormula,
            fieldId: fieldId,
            viewIds: [...formulaViews[fieldId]!, view.viewId],
          ),);
        } else {
          formulas[fieldId] = entry.value;
        }
        (formulaViews[fieldId] ??= []).add(view.viewId);
      }

      for (final entry in definitions.rollups.entries) {
        final fieldId = entry.key;
        final rawDefinition = rawRollupDefinitions[fieldId];
        backingFieldIds.add(fieldId);
        if (formulas.containsKey(fieldId)) {
          conflicts.add(ComputedFieldMigrationConflict(
            kind: ComputedFieldMigrationConflictKind.conflictingKinds,
            fieldId: fieldId,
            viewIds: [...formulaViews[fieldId]!, view.viewId],
          ),);
        }
        if (rollups.containsKey(fieldId) &&
            !const DeepCollectionEquality()
                .equals(rawRollups[fieldId], rawDefinition)) {
          conflicts.add(ComputedFieldMigrationConflict(
            kind: ComputedFieldMigrationConflictKind.conflictingRollup,
            fieldId: fieldId,
            viewIds: [...rollupViews[fieldId]!, view.viewId],
          ),);
        } else {
          rollups[fieldId] = entry.value;
          rawRollups[fieldId] = _deepFreeze(rawDefinition);
        }
        (rollupViews[fieldId] ??= []).add(view.viewId);
      }
    }

    final missingIds = expectedSet.difference(seenViewIds);
    if (missingIds.isNotEmpty) {
      conflicts.add(ComputedFieldMigrationConflict(
        kind: ComputedFieldMigrationConflictKind.incompleteViewSet,
        viewIds: missingIds.toList()..sort(),
      ),);
    }
    return ComputedFieldMigrationPlan._(
      formulas: Map.unmodifiable(formulas),
      rollups: Map.unmodifiable(rollups),
      rollupMetadata: Map.unmodifiable(rawRollups),
      backingFieldIds: Set.unmodifiable(backingFieldIds),
      rollbackSnapshots: List.unmodifiable(snapshots),
      conflicts: List.unmodifiable(conflicts),
    );
  }

  static List<String> _duplicates(List<String> values) {
    final seen = <String>{};
    final duplicates = <String>{};
    for (final value in values) {
      if (!seen.add(value)) duplicates.add(value);
    }
    return duplicates.toList()..sort();
  }

  static Object? _deepFreeze(Object? value) {
    if (value is Map) {
      return Map.unmodifiable({
        for (final entry in value.entries) entry.key: _deepFreeze(entry.value),
      });
    }
    if (value is List) {
      return List.unmodifiable(value.map(_deepFreeze));
    }
    return value;
  }
}
