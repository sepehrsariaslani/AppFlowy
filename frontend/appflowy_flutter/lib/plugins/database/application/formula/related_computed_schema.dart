import 'package:appflowy/plugins/database/application/formula/computed_field_migration_plan.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';

/// A read-only view of the registered computed metadata in a target database.
///
/// Computed properties currently use physical RichText backing fields but
/// their definitions live in ViewPB.extra. A physical field cannot safely be
/// classified by looking at just one linked view. This snapshot is only as
/// complete as the native workspace index; it is not a Cloud ACL certificate
/// or a transactional database snapshot.
class RelatedComputedSchema {
  RelatedComputedSchema._({
    required this.databaseId,
    required this.anchorViewId,
    required this.viewExtras,
    required this.computedFieldIds,
    required this.formulas,
    required this.rollups,
  });

  final String databaseId;
  final String anchorViewId;
  final Map<String, String> viewExtras;
  final Set<String> computedFieldIds;
  // The migration analyzer returns immutable, conflict-checked definitions.
  // Never infer a computed result from the physical backing RichText.
  final Map<String, String> formulas;
  final Map<String, RollupDefinition> rollups;

  static const maxViews = 64;

  /// Check the native index response instead of interpreting missing or
  /// malformed registrations as a database without computed properties.
  static List<String> checkedViewIds({
    required String databaseId,
    required String anchorViewId,
    required Iterable<DatabaseMetaPB> registrations,
  }) {
    if (databaseId.trim().isEmpty ||
        databaseId.trim() != databaseId ||
        anchorViewId.trim().isEmpty ||
        anchorViewId.trim() != anchorViewId) {
      _invalidIndex();
    }
    final ids = <String>{};
    for (final entry in registrations) {
      if (ids.length >= maxViews ||
          entry.databaseId != databaseId ||
          entry.viewId.trim().isEmpty ||
          entry.viewId.trim() != entry.viewId ||
          !ids.add(entry.viewId)) {
        _invalidIndex();
      }
    }
    if (!ids.contains(anchorViewId)) _invalidIndex();
    return ids.toList()..sort();
  }

  /// Acquire the registered metadata through the same guarded sequence used
  /// by Rollup, Formula Relation reads and local computed queries. Callbacks
  /// keep transport concerns outside the validation and make cancellation,
  /// revoked access, and partial responses regression-testable.
  static Future<RelatedComputedSchema> read({
    required String databaseId,
    required String anchorViewId,
    required Future<List<DatabaseMetaPB>> Function() readRegistrations,
    required Future<void> Function(String) requireReadAccess,
    required Future<ComputedFieldViewSnapshot> Function(String) readView,
    void Function(String)? watchView,
    bool Function()? canPublish,
  }) async {
    void ensureCurrent() {
      if (canPublish != null && !canPublish()) {
        throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
      }
    }

    Future<List<String>> readIds() async {
      ensureCurrent();
      await requireReadAccess(anchorViewId);
      ensureCurrent();
      final registrations = await readRegistrations();
      ensureCurrent();
      return checkedViewIds(
        databaseId: databaseId,
        anchorViewId: anchorViewId,
        registrations: registrations,
      );
    }

    final ids = await readIds();
    for (final id in ids) {
      watchView?.call(id);
    }
    final views = <ComputedFieldViewSnapshot>[];
    for (final id in ids) {
      ensureCurrent();
      await requireReadAccess(id);
      ensureCurrent();
      final view = await readView(id);
      ensureCurrent();
      if (view.viewId != id) _invalidIndex();
      views.add(view);
    }
    final currentIds = await readIds();
    if (!const ListEquality<String>().equals(ids, currentIds)) {
      throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
    }
    for (final id in ids) {
      ensureCurrent();
      await requireReadAccess(id);
      ensureCurrent();
    }
    return RelatedComputedSchema.fromViews(
      databaseId: databaseId,
      anchorViewId: anchorViewId,
      registeredViewIds: ids,
      views: views,
    );
  }

  /// Reuse the migration conflict analyzer, without writing or migrating
  /// anything. It verifies exact view coverage and all definitions, including
  /// unknown Rollup options, across legacy and current metadata.
  factory RelatedComputedSchema.fromViews({
    required String databaseId,
    required String anchorViewId,
    required List<String> registeredViewIds,
    required Iterable<ComputedFieldViewSnapshot> views,
  }) {
    final ids = checkedViewIds(
      databaseId: databaseId,
      anchorViewId: anchorViewId,
      registrations: registeredViewIds.map(
        (id) => DatabaseMetaPB(databaseId: databaseId, viewId: id),
      ),
    );
    final snapshots = views.toList(growable: false);
    final plan = ComputedFieldMigrationPlan.analyze(
      databaseViewIds: ids,
      views: snapshots,
    );
    if (plan.hasConflicts) {
      final definitionConflict = plan.conflicts.any(
        (conflict) => switch (conflict.kind) {
          ComputedFieldMigrationConflictKind.conflictingFormula ||
          ComputedFieldMigrationConflictKind.conflictingRollup ||
          ComputedFieldMigrationConflictKind.conflictingKinds => true,
          _ => false,
        },
      );
      throw FormatException(
        (definitionConflict
            ? 'databaseFormulaGraph.relatedDefinitionsConflict'
            : 'databaseFormulaGraph.relatedMetadataInvalid').tr(),
      );
    }
    return RelatedComputedSchema._(
      databaseId: databaseId,
      anchorViewId: anchorViewId,
      viewExtras: Map.unmodifiable({
        for (final view in snapshots) view.viewId: view.extraJson,
      }),
      computedFieldIds: Set.unmodifiable(plan.backingFieldIds),
      formulas: plan.formulas,
      rollups: plan.rollups,
    );
  }

  /// Conservative comparison: even a change to unrelated view metadata
  /// invalidates this generation. Do not retain potentially stale data.
  bool sameSnapshot(RelatedComputedSchema other) =>
      databaseId == other.databaseId &&
      anchorViewId == other.anchorViewId &&
      const MapEquality<String, String>().equals(viewExtras, other.viewExtras);

  static Never _invalidIndex() =>
      throw FormatException('databaseFormulaGraph.relatedViewIndexInvalid'.tr());
}
