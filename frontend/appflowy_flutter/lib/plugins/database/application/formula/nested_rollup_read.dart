import 'package:appflowy/plugins/database/application/formula/related_computed_schema.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';

typedef RollupPropertyKey = (String, String);

/// Database-scoped definitions and physical schema for one read generation.
class RollupDatabaseSchema {
  RollupDatabaseSchema({
    required this.metadata,
    required Iterable<FieldPB> fields,
  }) : fields = Map.unmodifiable({
          for (final field in fields) field.id: FieldPB.fromBuffer(field.writeToBuffer()),
        });

  final RelatedComputedSchema metadata;
  final Map<String, FieldPB> fields;

  String get databaseId => metadata.databaseId;
  String get viewId => metadata.anchorViewId;

  bool sameSnapshot(RollupDatabaseSchema other) {
    if (!metadata.sameSnapshot(other.metadata) ||
        fields.length != other.fields.length) {
      return false;
    }
    for (final entry in fields.entries) {
      final next = other.fields[entry.key];
      final field = entry.value;
      if (next == null ||
          field.fieldType != next.fieldType ||
          field.isPrimary != next.isPrimary ||
          !const ListEquality<int>().equals(
            field.typeOptionData, next.typeOptionData,
          )) {
        return false;
      }
    }
    return true;
  }
}

/// One resolved property path. A Rollup result type is not the physical
/// backing field type; list results have no numeric/date scalar type.
class NestedRollupPlan {
  const NestedRollupPlan._({
    required this.database,
    required this.field,
    required this.scalarType,
    this.definition,
    this.relation,
    this.target,
  });

  final RollupDatabaseSchema database;
  final FieldPB field;
  final FieldType? scalarType;
  final RollupDefinition? definition;
  final FieldPB? relation;
  final NestedRollupPlan? target;

  bool get isRollup => definition != null;

  static FieldType? scalarTypeFor(RollupAggregation aggregation) =>
      switch (aggregation.resultKind) {
        RollupResultKind.number || RollupResultKind.percentage => FieldType.Number,
        RollupResultKind.date || RollupResultKind.dateRange => FieldType.DateTime,
        RollupResultKind.list => null,
      };

  static void validateAggregation(RollupAggregation operation, FieldType? type) {
    if ((operation.requiresNumbers && type != FieldType.Number) ||
        (operation.requiresDates &&
            type != FieldType.DateTime &&
            type != FieldType.CreatedTime &&
            type != FieldType.LastEditedTime)) {
      _fail('relatedSchemaChanged');
    }
  }
}

typedef ReadRollupCells = Future<List<Object?>> Function(
  RollupDatabaseSchema database,
  FieldPB field,
  List<String> rowIds,
);
typedef AggregateRollup = Object? Function(
  RollupAggregation aggregation,
  List<Object?> values,
);

/// Bounded, read-only nested Rollup evaluator. One session is scoped to one
/// invocation; no data or authorization cache survives it. The caller must
/// supply guarded schema/cell reads and a local-workspace authorization check.
/// All physical values and schema are re-read before publishing the result.
/// This is optimistic validation, not an atomic server transaction.
class NestedRollupRead {
  NestedRollupRead({
    required this.loadDatabase,
    required this.readCells,
    required this.aggregate,
    required this.sameValue,
    this.canPublish,
    this.maxDepth = 12,
    this.maxDatabases = 16,
    this.maxCells = 4096,
    this.maxPlans = 256,
  });

  final Future<RollupDatabaseSchema> Function(String) loadDatabase;
  final ReadRollupCells readCells;
  final AggregateRollup aggregate;
  final bool Function(Object?, Object?) sameValue;
  final bool Function()? canPublish;
  final int maxDepth;
  final int maxDatabases;
  final int maxCells;
  final int maxPlans;

  final _databases = <String, RollupDatabaseSchema>{};
  final _reads = <_PhysicalRead>[];
  int _cells = 0;
  int _plans = 0;
  bool _sealed = false;

  void _ensureCurrent() {
    if (canPublish != null && !canPublish!()) _fail('relatedSchemaChanged');
  }

  void _ensureOpen() {
    _ensureCurrent();
    if (_sealed) _fail('relatedSchemaChanged');
  }

  Future<RollupDatabaseSchema> _database(String databaseId) async {
    _ensureOpen();
    if (databaseId.trim().isEmpty || databaseId.trim() != databaseId) {
      _fail('invalidRollup');
    }
    final existing = _databases[databaseId];
    if (existing != null) return existing;
    if (_databases.length >= maxDatabases) _fail('limit');
    final database = await loadDatabase(databaseId);
    _ensureOpen();
    if (database.databaseId != databaseId) _fail('relatedViewIndexInvalid');
    _databases[databaseId] = database;
    return database;
  }

  /// Resolve schema before touching any row, including when a relation is
  /// empty. Cycles use (databaseId, propertyId), not row identities.
  Future<NestedRollupPlan> plan(
    String databaseId,
    String fieldId, {
    RollupPropertyKey? forbidden,
  }) async {
    final active = <RollupPropertyKey>{if (forbidden != null) forbidden};

    Future<NestedRollupPlan> visit(String dbId, String id, int depth) async {
      _ensureOpen();
      final key = (dbId, id);
      if (!active.add(key)) _fail('cycle');
      if (depth > maxDepth || ++_plans > maxPlans) _fail('limit');
      final database = await _database(dbId);
      final field = database.fields[id];
      if (field == null) _fail('missingField');
      if (database.metadata.formulas.containsKey(id)) {
        // Formula result inference and cross-formula recursion are separate.
        _fail('nestedTargetUnsupported');
      }
      final definition = database.metadata.rollups[id];
      if (definition == null) {
        if (database.metadata.computedFieldIds.contains(id)) {
          _fail('relatedMetadataInvalid');
        }
        active.remove(key);
        return NestedRollupPlan._(
          database: database,
          field: field,
          scalarType: field.fieldType,
        );
      }
      if (field.fieldType != FieldType.RichText) _fail('relatedSchemaChanged');
      final relation = database.fields[definition.relationFieldId];
      if (relation == null ||
          relation.fieldType != FieldType.Relation ||
          database.metadata.computedFieldIds.contains(relation.id)) {
        _fail('invalidRollup');
      }
      late final RelationTypeOptionPB option;
      try {
        option = RelationTypeOptionPB.fromBuffer(relation.typeOptionData);
      } catch (_) {
        _fail('invalidRollup');
      }
      if (definition.targetFieldId.trim().isEmpty ||
          definition.targetFieldId.trim() != definition.targetFieldId) {
        _fail('invalidRollup');
      }
      final child = await visit(option.databaseId, definition.targetFieldId, depth + 1);
      NestedRollupPlan.validateAggregation(definition.aggregation, child.scalarType);
      active.remove(key);
      return NestedRollupPlan._(
        database: database,
        field: field,
        scalarType: NestedRollupPlan.scalarTypeFor(definition.aggregation),
        definition: definition,
        relation: relation,
        target: child,
      );
    }

    return visit(databaseId, fieldId, 0);
  }

  static List<String> _ids(Object? value) {
    if (value is! List) _fail('invalidRelationData');
    final ids = <String>{};
    for (final id in value) {
      if (id is! String || id.trim().isEmpty || id.trim() != id) {
        _fail('invalidRelationData');
      }
      ids.add(id);
    }
    return ids.toList(growable: false);
  }

  Future<List<Object?>> _read(
    RollupDatabaseSchema database,
    FieldPB field,
    List<String> ids,
  ) async {
    _ensureOpen();
    if (ids.length > maxCells - _cells || _reads.length >= maxPlans) {
      _fail('limit');
    }
    _cells += ids.length;
    final values = await readCells(database, field, ids);
    _ensureOpen();
    if (values.length != ids.length) _fail('incompleteAggregation');
    // Keep an immutable copy of the value tree. The transport supplies typed
    // values; no row/cell from this generation is written back.
    final snapshot = List<Object?>.unmodifiable(values.map(_freeze));
    _reads.add(_PhysicalRead(database, field, List.unmodifiable(ids), snapshot));
    return snapshot;
  }

  static Object? _freeze(Object? value) => value is List
      ? List<Object?>.unmodifiable(value.map(_freeze))
      : value;

  /// Evaluate the child once for the union of each parent's related rows,
  /// then aggregate separately in the original relation order. This prevents
  /// repeated fan-out reads and preserves explicit empty/null results.
  Future<List<Object?>> evaluate(
    NestedRollupPlan plan,
    List<String> rowIds,
  ) async {
    _ensureOpen();
    if (rowIds.length > maxCells ||
        _ids(rowIds).length != rowIds.length) {
      _fail('invalidRelationData');
    }
    if (!identical(_databases[plan.database.databaseId], plan.database)) {
      _fail('relatedSchemaChanged');
    }
    if (!plan.isRollup) return _read(plan.database, plan.field, rowIds);
    final relations = await _read(plan.database, plan.relation!, rowIds);
    final idsByRow = relations.map(_ids).toList(growable: false);
    final union = <String>{};
    for (final ids in idsByRow) {
      for (final id in ids) {
        union.add(id);
        if (union.length > maxCells) _fail('limit');
      }
    }
    final childRows = union.toList(growable: false);
    final childValues = await evaluate(plan.target!, childRows);
    final byRow = {
      for (var i = 0; i < childRows.length; i++) childRows[i]: childValues[i],
    };
    return [
      for (final ids in idsByRow)
        aggregate(plan.definition!.aggregation, [
          for (final id in ids)
            if (byRow.containsKey(id))
              byRow[id]
            else
              _fail('incompleteAggregation'),
        ]),
    ];
  }

  /// Seal the generation and compare every read, including relation cells
  /// and all schemas. No silent partial result or retry from stale data.
  Future<void> verify() async {
    _ensureOpen();
    _sealed = true;
    Future<void> verifySchemas() async {
      for (final database in _databases.values) {
        _ensureCurrent();
        final fresh = await loadDatabase(database.databaseId);
        _ensureCurrent();
        if (!database.sameSnapshot(fresh)) _fail('relatedSchemaChanged');
      }
    }

    await verifySchemas();
    for (final read in _reads) {
      _ensureCurrent();
      final fresh = await readCells(read.database, read.field, read.rowIds);
      _ensureCurrent();
      if (fresh.length != read.values.length) _fail('incompleteAggregation');
      for (var i = 0; i < fresh.length; i++) {
        if (!sameValue(read.values[i], fresh[i])) _fail('relatedSchemaChanged');
      }
    }
    await verifySchemas();
    _ensureCurrent();
  }
}

class _PhysicalRead {
  const _PhysicalRead(this.database, this.field, this.rowIds, this.values);

  final RollupDatabaseSchema database;
  final FieldPB field;
  final List<String> rowIds;
  final List<Object?> values;
}

class NestedRollupException extends FormatException {
  NestedRollupException(this.key) : super('databaseFormulaGraph.$key'.tr());

  final String key;
}

Never _fail(String key) => throw NestedRollupException(key);
