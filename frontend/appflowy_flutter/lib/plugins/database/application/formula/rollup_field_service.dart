import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_migration_plan.dart';
import 'package:appflowy/plugins/database/application/formula/related_computed_schema.dart';
import 'package:appflowy/plugins/database/application/formula/nested_rollup_read.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/related_data_watch.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart'
    show WorkspaceTypePB;
import 'package:appflowy_result/appflowy_result.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:intl/intl.dart' as intl;

/// UI-facing property descriptor. The physical field remains unchanged;
/// numeric/date choices use the computed logical output type instead.
class RollupTargetProperty {
  const RollupTargetProperty({
    required this.field,
    required this.scalarType,
    this.isRollup = false,
  });

  final FieldInfo field;
  final FieldType? scalarType;
  final bool isRollup;

  String get id => field.id;
  String get name => field.name;
}

typedef _LocalReadIdentity = (String, String);

class RollupFieldService {
  static final _definitionWrites = ComputedDefinitionWriteQueue();

  static Future<FlowyResult<void, FlowyError>> save({
    required DatabaseController databaseController,
    required String fieldId,
    required RollupDefinition definition,
  }) =>
      writeComputedDefinition(
        databaseController: databaseController,
        fieldId: fieldId,
        validate: () => _definitionValidationError(
          databaseController: databaseController,
          fieldId: fieldId,
          definition: definition,
        ),
        update: (extra) {
          ComputedFieldMetadata.read(extra).writeRollup(
            extra,
            fieldId: fieldId,
            definition: definition,
          );
        },
        onSaved: () => databaseController.setRollupField(fieldId, definition),
      );

  /// Shared write path for Formula and Rollup. Resolve the real backing field
  /// and all linked-view definitions before accepting a new definition.
  static Future<FlowyResult<void, FlowyError>> writeComputedDefinition({
    required DatabaseController databaseController,
    required String fieldId,
    Future<String?> Function()? validate,
    required void Function(Map<String, dynamic>) update,
    required void Function() onSaved,
  }) async {
    final viewId = databaseController.viewId;
    Never denied() => throw FormatException('databaseFormulaGraph.relatedAccessDenied'.tr());
    Never changed() => throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());

    Future<void> requireWritable() async {
      if (databaseController.isDisposed ||
          databaseController.viewId != viewId ||
          !await canWriteView(viewId)) denied();
      await _requireReadAccess(viewId);
    }

    try {
      await requireWritable();
      final databaseId = await _databaseIdForView(viewId);
      return await _definitionWrites.run<FlowyResult<void, FlowyError>>(
        databaseId,
        () async {
          await requireWritable();
          if (await _databaseIdForView(viewId) != databaseId) changed();
          final source = await _readRelatedComputedSchema(
            databaseId: databaseId, anchorViewId: viewId,
          );
          final raw = source.viewExtras[viewId]!;
          final definitions = ComputedFieldMetadata.readViewExtra(raw).definitions!;
          final oldFormula = databaseController.formulaForField(fieldId);
          final oldRollup = databaseController.rollupForField(fieldId);
          if (definitions.formulas[fieldId] != oldFormula ||
              !const DeepCollectionEquality().equals(
                definitions.rollups[fieldId]?.toJson(), oldRollup?.toJson(),
              )) changed();

          final fields = await _targetFields(viewId);
          final field = fields.where((field) => field.id == fieldId).firstOrNull;
          if (field == null || field.isPrimary ||
              field.fieldType != FieldType.RichText) changed();

          if (validate != null) {
            final error = await validate();
            if (error != null) throw FormatException(error);
          }
          // Validate the draft before starting the CAS so a conflicting
          // sibling definition yields a localized error instead of a partial
          // edit or a generic transport failure.
          final preview = raw.isEmpty
              ? <String, dynamic>{}
              : Map<String, dynamic>.from(jsonDecode(raw) as Map);
          source.applyViewUpdate(viewId: viewId, extra: preview, update: update);

          await requireWritable();
          final fresh = await _readRelatedComputedSchema(
            databaseId: databaseId, anchorViewId: viewId,
          );
          if (!source.sameSnapshot(fresh)) changed();
          final freshFields = await _targetFields(viewId);
          _requireSameFields(fields, freshFields, [fieldId]);
          // A Rollup's relation and destination may have changed while the
          // source and linked-view metadata were being read. Revalidate the
          // destination after those awaits, as close to the write as possible.
          // This narrows the race; only a server-side transaction can close it.
          if (validate != null) {
            final error = await validate();
            if (error != null) throw FormatException(error);
          }
          await requireWritable();

          final result = await ViewBackendService.updateViewExtra(
            viewId: viewId,
            update: (extra) => fresh.applyViewUpdate(
              viewId: viewId, extra: extra, update: update,
            ),
          );
          return result.fold(
            (_) {
              if (!databaseController.isDisposed &&
                  databaseController.viewId == viewId) onSaved();
              return FlowyResult<void, FlowyError>.success(null);
            },
            FlowyResult<void, FlowyError>.failure,
          );
        },
      );
    } on FormatException catch (error) {
      return FlowyResult.failure(FlowyError(msg: error.message.toString()));
    } catch (_) {
      return FlowyResult.failure(FlowyError(
        msg: 'databaseFormulaGraph.relatedReadFailed'.tr(),
      ));
    }
  }

  static Future<String?> _definitionValidationError({
    required DatabaseController databaseController,
    required String fieldId,
    required RollupDefinition definition,
  }) async {
    final relationField = databaseController.fieldController
        .getField(definition.relationFieldId);
    if (relationField == null ||
        relationField.fieldType != FieldType.Relation) {
      return 'databaseFormulaGraph.invalidRollup'.tr();
    }

    try {
      final targetFields = await targetPropertiesForRelation(
        databaseController: databaseController,
        relationFieldId: definition.relationFieldId,
        rootFieldId: fieldId,
        requestedFieldId: definition.targetFieldId,
      );
      final matchingFields = targetFields
          .where((field) => field.id == definition.targetFieldId)
          .toList(growable: false);
      if (matchingFields.isEmpty) {
        return 'databaseFormulaGraph.missingField'.tr();
      }

      NestedRollupPlan.validateAggregation(
        definition.aggregation, matchingFields.single.scalarType,
      );
    } on FormatException catch (error) {
      return error.message.toString();
    } catch (_) {
      return 'databaseFormulaGraph.relatedReadFailed'.tr();
    }

    return null;
  }

  static Future<List<FieldInfo>> targetFieldsForRelation({
    required DatabaseController databaseController,
    required String relationFieldId,
  }) async =>
      (await targetPropertiesForRelation(
        databaseController: databaseController,
        relationFieldId: relationFieldId,
      )).map((property) => property.field).toList(growable: false);

  static Future<List<RollupTargetProperty>> targetPropertiesForRelation({
    required DatabaseController databaseController,
    required String relationFieldId,
    String? rootFieldId,
    String? requestedFieldId,
  }) async {
    await _requireReadAccess(databaseController.viewId);
    final relationField = await _checkedRelationField(
      databaseController, relationFieldId,
    );
    final relationOption =
        RelationTypeOptionPB.fromBuffer(relationField.typeOptionData);
    if (relationOption.databaseId.isEmpty) {
      throw FormatException('databaseFormulaGraph.invalidRollup'.tr());
    }

    final targetViewId = await _targetViewId(relationOption.databaseId);
    if (targetViewId == null) {
      throw FormatException('databaseFormulaGraph.invalidRollup'.tr());
    }
    await _requireReadAccess(targetViewId);
    final schema = await _readRelatedComputedSchema(
      databaseId: relationOption.databaseId,
      anchorViewId: targetViewId,
    );
    final fields = await _targetFields(targetViewId);
    await _requireReadAccess(databaseController.viewId);
    final currentSource = await _checkedRelationField(
      databaseController, relationFieldId,
    );
    if (!const ListEquality<int>().equals(
          currentSource.typeOptionData, relationField.typeOptionData,
        ) ||
        await _targetViewId(relationOption.databaseId) != targetViewId) {
      throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
    }
    final latest = await _readRelatedComputedSchema(
      databaseId: relationOption.databaseId,
      anchorViewId: targetViewId,
    );
    if (!schema.sameSnapshot(latest)) {
      throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
    }
    final latestFields = await _targetFields(targetViewId);
    _requireSameFields(fields, latestFields, fields.map((field) => field.id));
    if (fields.length != latestFields.length) {
      throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
    }
    await _requireReadAccess(targetViewId);
    await _requireReadAccess(databaseController.viewId);
    final rootKey = rootFieldId == null
        ? null
        : (await _databaseIdForView(databaseController.viewId), rootFieldId);
    final targets = <RollupTargetProperty>[];
    final candidates = latestFields.where((field) =>
        requestedFieldId == null || field.id == requestedFieldId);
    final identity = latest.rollups.isEmpty ? null : await _localIdentity();
    // Reuse a single bounded schema session for all picker candidates.
    // Shared schemas are loaded once, and budget exhaustion is explicit.
    final selectorSession = identity == null ? null : _nestedSession(identity);
    var plannedAny = false;
    // Selectively validate only the chosen property during save. The
    // selector can omit an unsupported chain without hiding physical fields.
    for (final field in candidates) {
      final key = (relationOption.databaseId, field.id);
      if (key == rootKey) {
        if (requestedFieldId != null) {
          throw FormatException('databaseFormulaGraph.cycle'.tr());
        }
        continue;
      }
      if (!latest.computedFieldIds.contains(field.id)) {
        targets.add(RollupTargetProperty(
          field: FieldInfo.initial(field), scalarType: field.fieldType,
        ));
        continue;
      }
      if (!latest.rollups.containsKey(field.id)) {
        if (requestedFieldId != null) {
          throw FormatException('databaseFormulaGraph.nestedTargetUnsupported'.tr());
        }
        continue;
      }
      if (selectorSession == null) {
        if (requestedFieldId != null) {
          throw FormatException('databaseFormulaGraph.nestedLocalOnly'.tr());
        }
        continue;
      }
      try {
        final plan = await selectorSession.plan(
          relationOption.databaseId, field.id, forbidden: rootKey,
        );
        _requireSameDatabase(
          RollupDatabaseSchema(metadata: latest, fields: latestFields),
          plan.database,
        );
        plannedAny = true;
        targets.add(RollupTargetProperty(
          field: FieldInfo.initial(field),
          scalarType: plan.scalarType,
          isRollup: true,
        ));
      } on NestedRollupException catch (error) {
        if (requestedFieldId != null || error.key == 'limit') rethrow;
      } on FormatException {
        if (requestedFieldId != null) rethrow;
      }
    }
    if (plannedAny) {
      await selectorSession!.verify();
      await _requireLocalIdentity(identity!);
    }
    await _requireReadAccess(databaseController.viewId);
    final finalSource = await _checkedRelationField(
      databaseController, relationFieldId,
    );
    if (!const ListEquality<int>().equals(
          relationField.typeOptionData, finalSource.typeOptionData,
        ) ||
        await _targetViewId(relationOption.databaseId) != targetViewId) {
      throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
    }
    return targets;
  }

  static Future<List<Object?>> loadRelatedValues({
    required DatabaseController databaseController,
    required String relationFieldId,
    required String targetFieldId,
    required List<String> relatedRowIds,
    RollupAggregation? aggregation,
    RelatedDataWatch? watch,
    Future<void> Function()? verifySource,
  }) async {
    final pages = await loadRelatedPages(
      databaseController: databaseController,
      relationFieldId: relationFieldId,
      targetFieldIds: {targetFieldId},
      relatedRowIds: relatedRowIds,
      watch: watch,
      verifySource: verifySource,
      rollups: [
        if (aggregation != null)
          RollupDefinition(
            relationFieldId: relationFieldId,
            targetFieldId: targetFieldId,
            aggregation: aggregation,
          ),
      ],
    );
    return [
      for (final page in resolveRelatedPages(relatedRowIds, pages))
        page.property(targetFieldId),
    ];
  }

  /// A missing cell in a verified row is empty; a malformed value is not.
  /// Rust RelationCellDataPB contains repeated strings, but the evaluator
  /// accepts dynamically typed values from other callers.
  static List<String> relationIds(Object? value) {
    if (value is! List) {
      throw FormatException('databaseFormulaGraph.invalidRelationData'.tr());
    }
    final ids = <String>{};
    for (final id in value) {
      if (id is! String || id.trim().isEmpty || id.trim() != id) {
        throw FormatException('databaseFormulaGraph.invalidRelationData'.tr());
      }
      ids.add(id);
    }
    return ids.toList(growable: false);
  }

  static Future<List<String>> readRelationIds({
    required DatabaseController databaseController,
    required String relationFieldId,
    required String rowId,
  }) async {
    final viewId = databaseController.viewId;
    await _requireReadAccess(viewId);
    final field = await _checkedRelationField(databaseController, relationFieldId);
    await _requireRows(viewId, [rowId]);
    final result = await CellBackendService.getCell(
      viewId: viewId,
      cellContext: CellContext(fieldId: relationFieldId, rowId: rowId),
    );
    final value = result.fold(
      (cell) => checkedCellValue(cell, field, rowId, allowUntypedEmpty: true),
      (_) => throw FormatException('databaseFormulaGraph.relatedReadFailed'.tr()),
    );
    await _requireReadAccess(viewId);
    await _requireRows(viewId, [rowId]);
    final current = await _checkedRelationField(databaseController, relationFieldId);
    if (!const ListEquality<int>().equals(current.typeOptionData, field.typeOptionData)) {
      throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
    }
    return relationIds(value);
  }

  static void requireSameRelationIds(List<String> before, List<String> after) {
    if (!const ListEquality<String>().equals(
          relationIds(before), relationIds(after),
        )) {
      throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
    }
  }

  /// Re-read the source Relation before publishing a computed cell. Target
  /// revalidation alone cannot detect a change to the original row's link.
  static Future<void> requireCurrentRelationIds({
    required DatabaseController databaseController,
    required String relationFieldId,
    required String rowId,
    required List<String> expected,
  }) async {
    final current = await readRelationIds(
      databaseController: databaseController,
      relationFieldId: relationFieldId,
      rowId: rowId,
    );
    requireSameRelationIds(expected, current);
  }

  /// Rust GetCell can return an empty, untyped CellPB for an absent cell.
  /// Accept it only with separate row/schema validation by the caller.
  static Object? checkedCellValue(
    CellPB cell,
    FieldPB field,
    String rowId, {
    bool allowUntypedEmpty = false,
  }) {
    if (cell.fieldId != field.id ||
        cell.rowId != rowId ||
        (cell.hasFieldType() && cell.fieldType != field.fieldType) ||
        (!cell.hasFieldType() && (!allowUntypedEmpty || cell.data.isNotEmpty))) {
      throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
    }
    return parseCellValue(field.fieldType, cell.data);
  }

  static void validateAggregation(
    RollupAggregation aggregation,
    FieldType targetType,
  ) {
    if ((aggregation.requiresNumbers && targetType != FieldType.Number) ||
        (aggregation.requiresDates &&
            targetType != FieldType.DateTime &&
            targetType != FieldType.CreatedTime &&
            targetType != FieldType.LastEditedTime)) {
      throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
    }
  }

  /// Compare the fresh backend schema with the controller that supplied the
  /// formula/query. A removed or retargeted relation must not be interpreted
  /// as an empty cell simply because GetCell returns CellPB.empty.
  static Future<FieldPB> _checkedRelationField(
    DatabaseController controller,
    String fieldId,
  ) async {
    final cached = controller.fieldController.getField(fieldId);
    final fields = await _targetFields(controller.viewId);
    final fresh = fields.where((field) => field.id == fieldId).firstOrNull;
    if (cached == null || fresh == null ||
        cached.fieldType != FieldType.Relation ||
        fresh.fieldType != FieldType.Relation ||
        !const ListEquality<int>().equals(
          cached.field.typeOptionData, fresh.typeOptionData,
        )) {
      throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
    }
    return fresh;
  }

  static Future<void> _requireReadAccess(String viewId) async {
    if (!await RustPageAccessLevelRepositoryImpl().canReadPage(viewId)) {
      throw FormatException('databaseFormulaGraph.relatedAccessDenied'.tr());
    }
  }

  static Future<void> _requireRows(String viewId, List<String> rowIds) async {
    const batchSize = 12;
    for (var offset = 0; offset < rowIds.length; offset += batchSize) {
      await Future.wait(rowIds.skip(offset).take(batchSize).map((id) async {
        final result = await RowBackendService.getRow(viewId: viewId, rowId: id);
        validateRelatedRow(id, result.fold((row) => row, (_) => null));
      }));
    }
  }

  static void validateRelatedRow(String expectedId, RowMetaPB? row) {
    if (expectedId.isEmpty || row?.id != expectedId) {
      throw FormatException('databaseFormulaGraph.relatedRowMissing'.tr());
    }
  }

  static Future<List<Object?>> _loadValues({
    required String viewId,
    required FieldPB field,
    required List<String> rowIds,
  }) async {
    final values = <Object?>[];
    const batchSize = 12;
    for (var offset = 0; offset < rowIds.length; offset += batchSize) {
      final batch = rowIds.skip(offset).take(batchSize);
      values.addAll(await Future.wait(batch.map((rowId) async {
        final result = await CellBackendService.getCell(
          viewId: viewId,
          cellContext: CellContext(fieldId: field.id, rowId: rowId),
        );
        return result.fold(
          (cell) => checkedCellValue(cell, field, rowId, allowUntypedEmpty: true),
          (_) => throw FormatException('databaseFormulaGraph.relatedReadFailed'.tr()),
        );
      })));
    }
    return values;
  }

  static Future<Map<String, FormulaPageReference>> loadRelatedPages({
    required DatabaseController databaseController,
    required String relationFieldId,
    required Set<String> targetFieldIds,
    required List<String> relatedRowIds,
    Iterable<RollupDefinition> rollups = const [],
    RelatedDataWatch? watch,
    Future<void> Function()? verifySource,
  }) async {
    final ids = relationIds(relatedRowIds);
    await databaseController.requireCurrentComputedReadContext();
    final relationField = await _checkedRelationField(
      databaseController, relationFieldId,
    );
    final relationOption =
        RelationTypeOptionPB.fromBuffer(relationField.typeOptionData);
    if (relationOption.databaseId.isEmpty) {
      throw FormatException('databaseFormulaGraph.invalidRollup'.tr());
    }
    final targetViewId = await _targetViewId(relationOption.databaseId);
    if (targetViewId == null) {
      throw FormatException('databaseFormulaGraph.invalidRollup'.tr());
    }

    watch?.watchView(targetViewId);
    watch?.watchFieldsAndCells(targetFieldIds, const []);
    await _requireReadAccess(targetViewId);
    final schema = await _readRelatedComputedSchema(
      databaseId: relationOption.databaseId,
      anchorViewId: targetViewId,
      watch: watch,
    );
    final fields = await _targetFields(targetViewId);
    final computedFieldIds = schema.computedFieldIds;
    if (targetFieldIds.any(schema.formulas.containsKey)) {
      throw FormatException('databaseFormulaGraph.nestedTargetUnsupported'.tr());
    }
    final hasNested = targetFieldIds.any(schema.rollups.containsKey);
    final identity = hasNested ? await _localIdentity() : null;
    if (hasNested && identity == null) {
      throw FormatException('databaseFormulaGraph.nestedLocalOnly'.tr());
    }
    final session = identity == null ? null : _nestedSession(identity, watch: watch);
    final plans = <String, NestedRollupPlan>{};
    final databaseSchema = RollupDatabaseSchema(metadata: schema, fields: fields);
    if (session != null) {
      for (final fieldId in targetFieldIds) {
        final plan = await session.plan(relationOption.databaseId, fieldId);
        _requireSameDatabase(databaseSchema, plan.database);
        plans[fieldId] = plan;
      }
    } else if (targetFieldIds.any(computedFieldIds.contains)) {
      throw FormatException('databaseFormulaGraph.nestedTargetUnsupported'.tr());
    }
    for (final rollup in rollups) {
      if (rollup.relationFieldId != relationFieldId ||
          !targetFieldIds.contains(rollup.targetFieldId)) {
        throw FormatException('databaseFormulaGraph.invalidRollup'.tr());
      }
      final target = fields.where((field) => field.id == rollup.targetFieldId).firstOrNull;
      if (target == null) {
        throw FormatException('databaseFormulaGraph.missingField'.tr());
      }
      NestedRollupPlan.validateAggregation(
        rollup.aggregation,
        session == null ? target.fieldType : plans[rollup.targetFieldId]!.scalarType,
      );
    }
    final primaryField = fields.where((field) => field.isPrimary).firstOrNull;
    final fieldIds = <String>{
      ...targetFieldIds,
      if (primaryField != null && !computedFieldIds.contains(primaryField.id))
        primaryField.id,
    };

    // Never synthesize page identities when there is no readable property
    // through which to resolve the requested rows.
    if (ids.isNotEmpty && fieldIds.isEmpty) {
      throw FormatException('databaseFormulaGraph.invalidRollup'.tr());
    }

    watch?.watchFieldsAndCells(fieldIds, ids);
    await _requireRows(targetViewId, ids);
    final valuesByField = <String, List<Object?>>{};
    for (final fieldId in fieldIds) {
      final field = fields.firstWhere(
        (field) => field.id == fieldId,
        orElse: () => throw FormatException('databaseFormulaGraph.missingField'.tr()),
      );
      if (session == null) {
        valuesByField[fieldId] = await _loadValues(
          viewId: targetViewId,
          field: field,
          rowIds: ids,
        );
      } else {
        final plan = plans[fieldId] ??
            await session.plan(relationOption.databaseId, fieldId);
        _requireSameDatabase(databaseSchema, plan.database);
        valuesByField[fieldId] = await session.evaluate(plan, ids);
      }
    }

    // Recheck access, row membership and the schema after asynchronous reads.
    // These are client checks, not an atomic server snapshot.
    await _requireReadAccess(targetViewId);
    await _requireRows(targetViewId, ids);
    await databaseController.requireCurrentComputedReadContext();
    final currentSource = await _checkedRelationField(
      databaseController, relationFieldId,
    );
    if (!const ListEquality<int>().equals(
          currentSource.typeOptionData, relationField.typeOptionData,
        ) ||
        await _targetViewId(relationOption.databaseId) != targetViewId) {
      throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
    }
    final latestSchema = await _readRelatedComputedSchema(
      databaseId: relationOption.databaseId,
      anchorViewId: targetViewId,
      watch: watch,
    );
    if (!schema.sameSnapshot(latestSchema) ||
        (session == null && fieldIds.any(latestSchema.computedFieldIds.contains))) {
      throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
    }
    final latestFields = await _targetFields(targetViewId);
    _requireSameFields(fields, latestFields, fieldIds);
    if (session != null) {
      await session.verify();
      await _requireLocalIdentity(identity!);
    } else {
      // Physical targets must be checked too: a row may change while the
      // other fields and linked-view metadata are being loaded.
      for (final entry in valuesByField.entries) {
        final field = fields.firstWhere((field) => field.id == entry.key);
        final current = await _loadValues(
          viewId: targetViewId,
          field: field,
          rowIds: ids,
        );
        requireSameRelatedValues(entry.value, current);
      }
      await _requireReadAccess(targetViewId);
      await _requireRows(targetViewId, ids);
      final verifiedSchema = await _readRelatedComputedSchema(
        databaseId: relationOption.databaseId,
        anchorViewId: targetViewId,
        watch: watch,
      );
      if (!schema.sameSnapshot(verifiedSchema)) {
        throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
      }
      _requireSameFields(fields, await _targetFields(targetViewId), fieldIds);
    }
    await _requireReadAccess(targetViewId);
    await verifySource?.call();
    await databaseController.requireCurrentComputedReadContext();
    if (watch != null && !watch.canPublish) {
      throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
    }

    return {
      for (var rowIndex = 0; rowIndex < ids.length; rowIndex++)
        ids[rowIndex]: FormulaPageReference(
          id: ids[rowIndex],
          primaryFieldId:
              primaryField != null && fieldIds.contains(primaryField.id)
                  ? primaryField.id
                  : null,
          properties: {
            for (final entry in valuesByField.entries)
              entry.key: entry.value[rowIndex],
          },
        ),
    };
  }

  /// Compares physical values without depending on localized display text.
  static void requireSameRelatedValues(List<Object?> before, List<Object?> after) {
    if (before.length != after.length) {
      throw FormatException('databaseFormulaGraph.incompleteAggregation'.tr());
    }
    for (var index = 0; index < before.length; index++) {
      if (_distinctKey(before[index]) != _distinctKey(after[index])) {
        throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
      }
    }
  }

  /// Resolve every requested ID, preserving its first occurrence and order.
  /// A partial read is not an empty relation and must not silently affect a
  /// count, percentage, filter, sort, or formula result.
  static List<FormulaPageReference> resolveRelatedPages(
    Iterable<String> rowIds,
    Map<String, FormulaPageReference> loaded,
  ) {
    return [
      for (final id in rowIds.toSet())
        if (id.isNotEmpty && loaded[id]?.id == id)
          loaded[id]!
        else
          throw FormatException('databaseFormulaGraph.invalidRollup'.tr()),
    ];
  }

  static Object? aggregate({
    required RollupAggregation aggregation,
    required List<Object?> values,
    required int totalRelatedRows,
    bool typed = false,
  }) {
    // Every verified related row contributes one value, including null.
    if (totalRelatedRows < 0 || values.length != totalRelatedRows) {
      throw FormatException('databaseFormulaGraph.incompleteAggregation'.tr());
    }
    final nonEmpty = values.where(_hasValue).toList(growable: false);
    // Distinctness must not depend on the current locale, display precision,
    // a list separator, or formatted date strings. Only compute it for the
    // two operations that need it.
    List<Object?> uniqueValues() {
      final seen = <Object?>{};
      return [
        for (final value in nonEmpty)
          if (seen.add(_distinctKey(value))) value,
      ];
    }

    switch (aggregation) {
      case RollupAggregation.showOriginal:
        return typed ? List<Object?>.of(nonEmpty) : nonEmpty.map(_display).join('، ');
      case RollupAggregation.showUnique:
        final unique = uniqueValues();
        return typed ? unique : unique.map(_display).join('، ');
      case RollupAggregation.countAll:
        return totalRelatedRows;
      case RollupAggregation.countValues:
        return nonEmpty.length;
      case RollupAggregation.countUnique:
        return uniqueValues().length;
      case RollupAggregation.percentEmpty:
      case RollupAggregation.percentNotEmpty:
        if (totalRelatedRows == 0) return typed ? 0.0 : '0%';
        final count = aggregation == RollupAggregation.percentEmpty
            ? totalRelatedRows - nonEmpty.length
            : nonEmpty.length;
        final fraction = count / totalRelatedRows;
        return typed ? fraction : '${(fraction * 100).round()}%';
      case RollupAggregation.sum:
      case RollupAggregation.average:
      case RollupAggregation.median:
      case RollupAggregation.minimum:
      case RollupAggregation.maximum:
      case RollupAggregation.range:
        final numbers = <double>[];
        for (final value in values) {
          if (value == null) continue;
          // Only explicit null is an empty numeric cell. Empty strings or
          // lists are incompatible payloads, not an absent number.
          // Typed Rollup input must not use Formula's coercion rules.
          if (value is! num || !value.isFinite) {
            throw FormatException('databaseFormulaGraph.invalidComputedValue'.tr());
          }
          numbers.add(value.toDouble());
        }
        if (numbers.isEmpty) return null;
        numbers.sort();
        final minimum = numbers.first;
        final maximum = numbers.last;
        final result = switch (aggregation) {
          RollupAggregation.sum => numbers.reduce((a, b) => a + b),
          RollupAggregation.average =>
            numbers.reduce((a, b) => a + b) / numbers.length,
          RollupAggregation.median => numbers.length.isOdd
              ? numbers[numbers.length ~/ 2]
              : (numbers[(numbers.length ~/ 2) - 1] +
                      numbers[numbers.length ~/ 2]) /
                  2,
          RollupAggregation.minimum => minimum,
          RollupAggregation.maximum => maximum,
          RollupAggregation.range => maximum - minimum,
          _ => null,
        };
        if (result != null && !result.isFinite) {
          throw FormatException('databaseFormulaGraph.invalidComputedValue'.tr());
        }
        return result;
      case RollupAggregation.earliestDate:
      case RollupAggregation.latestDate:
      case RollupAggregation.dateRange:
        final dates = <DateTime>[];
        for (final value in values) {
          if (value == null) continue;
          if (value is DateTime) {
            dates.add(value);
          } else if (value is FormulaDateRangeValue) {
            dates.add(value.start);
          } else {
            throw FormatException('databaseFormulaGraph.invalidComputedValue'.tr());
          }
        }
        dates.sort();
        if (dates.isEmpty) return null;
        final first = dates.first;
        final last = dates.last;
        return switch (aggregation) {
          RollupAggregation.earliestDate => typed ? first : _formatDate(first),
          RollupAggregation.latestDate => typed ? last : _formatDate(last),
          RollupAggregation.dateRange => typed
              ? FormulaDateRangeValue(start: first, end: last)
              : '${_formatDate(first)} – ${_formatDate(last)}',
          _ => null,
        };
    }
  }

  /// Decodes the typed cell payload used by the row and query snapshot APIs.
  static Object? parseCellValue(FieldType fieldType, List<int> data) {
    if (data.isEmpty) {
      return fieldType == FieldType.Relation ? const <String>[] : null;
    }
    try {
      return switch (fieldType) {
        FieldType.Number =>
          parseNumberValue(utf8.decode(data)),
        FieldType.RichText ||
        FieldType.URL ||
        FieldType.Summary ||
        FieldType.Translate =>
          utf8.decode(data),
        FieldType.Checkbox => CheckboxCellDataPB.fromBuffer(data).isChecked,
        FieldType.SingleSelect => SelectOptionCellDataPB.fromBuffer(data)
                .selectOptions
                .map((option) => option.name)
                .firstOrNull ??
            '',
        FieldType.MultiSelect => SelectOptionCellDataPB.fromBuffer(data)
            .selectOptions
            .map((option) => option.name)
            .toList(growable: false),
        FieldType.DateTime => parseDateValue(DateCellDataPB.fromBuffer(data)),
        FieldType.CreatedTime ||
        FieldType.LastEditedTime =>
          parseTimestampValue(TimestampCellDataPB.fromBuffer(data)),
        FieldType.Time => TimeCellDataPB.fromBuffer(data).time.toInt(),
        FieldType.Checklist => ChecklistCellDataPB.fromBuffer(data).percentage,
        FieldType.Relation =>
          relationIds(RelationCellDataPB.fromBuffer(data).rowIds),
        FieldType.Media => MediaCellDataPB.fromBuffer(data).files.length,
        _ => utf8.decode(data),
      };
    } on FormatException {
      rethrow;
    } catch (_) {
      throw FormatException('databaseFormulaGraph.relatedReadFailed'.tr());
    }
  }

  static DateTime? _dateFromSeconds(int? seconds) => seconds == null
      ? null
      : DateTime.fromMillisecondsSinceEpoch(seconds * 1000);

  /// Shared physical Number decoder for direct cells and raw snapshots.
  /// A real empty value is null; malformed or non-finite data is an error.
  static double? parseNumberValue(Object? value) {
    if (value == null || (value is String && value.trim().isEmpty)) {
      return null;
    }
    if (value is! String && value is! num) {
      throw FormatException('databaseFormulaGraph.invalidComputedValue'.tr());
    }
    if (value is String && value.trim().replaceAll('٬', '').isEmpty) {
      throw FormatException('databaseFormulaGraph.invalidComputedValue'.tr());
    }
    final number = FormulaExpressionEvaluator.numberPropertyValue(value);
    if (number == null) {
      throw FormatException('databaseFormulaGraph.invalidComputedValue'.tr());
    }
    return number;
  }

  static Object? parseDateValue(DateCellDataPB cell) {
    if (!cell.hasTimestamp()) {
      if (cell.hasEndTimestamp()) {
        throw FormatException('databaseFormulaGraph.invalidComputedValue'.tr());
      }
      return null;
    }
    final start = _dateFromSeconds(cell.timestamp.toInt());
    if (start == null) return null;
    if (!cell.isRange || !cell.hasEndTimestamp()) return start;
    return FormulaDateRangeValue(
      start: start,
      end: _dateFromSeconds(cell.endTimestamp.toInt()),
    );
  }

  /// Rust's date_time is display text (possibly localized or date-only);
  /// the optional epoch is the authoritative value when present.
  static DateTime? parseTimestampValue(TimestampCellDataPB data) {
    if (data.hasTimestamp()) {
      return _dateFromSeconds(data.timestamp.toInt());
    }
    if (data.dateTime.trim().isEmpty) return null;
    final parsed = DateTime.tryParse(data.dateTime);
    if (parsed == null) {
      throw FormatException('databaseFormulaGraph.invalidComputedValue'.tr());
    }
    // Preserve compatibility with a readable legacy ISO-only payload.
    return parsed.toLocal();
  }

  static Object? _distinctKey(Object? value) {
    if (value is DateTime) {
      return (0, value.microsecondsSinceEpoch);
    }
    if (value is FormulaDateRangeValue) {
      return (
        1,
        value.start.microsecondsSinceEpoch,
        value.end?.microsecondsSinceEpoch,
      );
    }
    if (value is Iterable) {
      return _RollupListKey(value.map(_distinctKey));
    }
    // Dart numeric equality treats 1 and 1.0 alike but does not collapse
    // numbers, booleans and strings with the same displayed spelling.
    return value;
  }

  static bool _hasValue(Object? value) {
    if (value == null) return false;
    if (value is String) return value.trim().isNotEmpty;
    if (value is Iterable) return value.isNotEmpty;
    return true;
  }

  static String _display(Object? value) {
    if (value is DateTime) return _formatDate(value);
    return FormulaExpressionEvaluator.displayValue(value);
  }

  static String _formatDate(DateTime value) => intl.DateFormat.yMd().format(value);

  static Future<String?> _targetViewId(String databaseId) async {
    final result = await DatabaseEventGetDefaultDatabaseViewId(
      DatabaseIdPB(value: databaseId),
    ).send();
    return result.fold((view) => view.value, (_) => null);
  }

  static Future<List<FieldPB>> _targetFields(String viewId) async {
    final result = await FieldBackendService.getFields(viewId: viewId);
    return result.fold(
      (fields) {
        final ids = <String>{};
        if (fields.any((field) =>
            field.id.isEmpty || !ids.add(field.id))) {
          throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
        }
        return fields;
      },
      (_) => throw FormatException('databaseFormulaGraph.relatedReadFailed'.tr()),
    );
  }

  static void _requireSameFields(
    List<FieldPB> beforeFields,
    List<FieldPB> afterFields,
    Iterable<String> fieldIds,
  ) {
    final beforeById = {for (final field in beforeFields) field.id: field};
    final afterById = {for (final field in afterFields) field.id: field};
    for (final id in fieldIds) {
      final before = beforeById[id];
      final after = afterById[id];
      if (before == null ||
          after == null ||
          before.fieldType != after.fieldType ||
          before.isPrimary != after.isPrimary ||
          !const ListEquality<int>().equals(
            before.typeOptionData, after.typeOptionData,
          )) {
        throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
      }
    }
  }

  static Future<String> _databaseIdForView(String viewId) async {
    await _requireReadAccess(viewId);
    final result = await DatabaseEventGetDatabaseId(
      DatabaseViewIdPB(value: viewId),
    ).send();
    final id = result.fold((database) => database.value, (_) => '');
    if (id.trim().isEmpty || id.trim() != id) {
      throw FormatException('databaseFormulaGraph.relatedViewIndexInvalid'.tr());
    }
    return id;
  }

  /// Nested reads are enabled only in an explicitly local workspace.
  /// A Cloud workspace may expose an incomplete local registry. Do not
  /// mistake the availability of cached pages for server authorization.
  static Future<_LocalReadIdentity?> _localIdentity() async {
    try {
      final user = (await UserBackendService.getCurrentUserProfile())
          .fold((value) => value, (_) => null);
      final workspace = (await RustPageAccessLevelRepositoryImpl()
          .getCurrentWorkspace()).fold((value) => value, (_) => null);
      if (user == null ||
          workspace == null ||
          user.workspaceType != WorkspaceTypePB.LocalW ||
          workspace.workspaceType != WorkspaceTypePB.LocalW ||
          workspace.workspaceId.isEmpty) return null;
      return (user.id.toString(), workspace.workspaceId);
    } catch (_) {
      return null;
    }
  }

  static Future<void> _requireLocalIdentity(_LocalReadIdentity expected) async {
    if (await _localIdentity() != expected) {
      throw FormatException('databaseFormulaGraph.nestedLocalOnly'.tr());
    }
  }

  static void _requireSameDatabase(
    RollupDatabaseSchema before,
    RollupDatabaseSchema after,
  ) {
    if (!before.sameSnapshot(after)) {
      throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
    }
  }

  static NestedRollupRead _nestedSession(
    _LocalReadIdentity identity, {
    RelatedDataWatch? watch,
  }) =>
      NestedRollupRead(
        loadDatabase: (databaseId) async {
          await _requireLocalIdentity(identity);
          final viewId = await _targetViewId(databaseId);
          if (viewId == null || viewId.isEmpty) {
            throw FormatException('databaseFormulaGraph.invalidRollup'.tr());
          }
          final metadata = await _readRelatedComputedSchema(
            databaseId: databaseId, anchorViewId: viewId, watch: watch,
          );
          final fields = await _targetFields(viewId);
          await _requireReadAccess(viewId);
          await _requireLocalIdentity(identity);
          return RollupDatabaseSchema(metadata: metadata, fields: fields);
        },
        readCells: (database, field, rowIds) async {
          await _requireLocalIdentity(identity);
          await _requireReadAccess(database.viewId);
          watch?.watchFieldsAndCells([field.id], rowIds);
          await _requireRows(database.viewId, rowIds);
          final values = await _loadValues(
            viewId: database.viewId, field: field, rowIds: rowIds,
          );
          await _requireReadAccess(database.viewId);
          await _requireRows(database.viewId, rowIds);
          await _requireLocalIdentity(identity);
          return values;
        },
        aggregate: (operation, values) => aggregate(
          aggregation: operation,
          values: values,
          totalRelatedRows: values.length,
          typed: true,
        ),
        sameValue: (before, after) => _distinctKey(before) == _distinctKey(after),
        canPublish: watch == null ? null : () => watch.canPublish,
      );

  static Future<RelatedComputedSchema> _readRelatedComputedSchema({
    required String databaseId,
    required String anchorViewId,
    RelatedDataWatch? watch,
  }) =>
      RelatedComputedSchema.read(
        databaseId: databaseId,
        anchorViewId: anchorViewId,
        requireReadAccess: _requireReadAccess,
        readRegistrations: () async {
          final result = await DatabaseEventGetDatabaseViewIds(
            DatabaseViewIdPB(value: anchorViewId),
          ).send();
          return result.fold(
            (registrations) => registrations.items,
            (_) => throw FormatException(
              'databaseFormulaGraph.relatedViewIndexInvalid'.tr(),
            ),
          );
        },
        readView: (id) async {
          final result = await ViewBackendService.getView(id);
          return result.fold(
            (view) => ComputedFieldViewSnapshot(
              viewId: view.id,
              extraJson: view.extra,
            ),
            (_) => throw FormatException(
              'databaseFormulaGraph.relatedReadFailed'.tr(),
            ),
          );
        },
        watchView: watch?.watchView,
        canPublish: watch == null ? null : () => watch.canPublish,
      );
}

/// Structural list equality for typed Rollup values, including nested lists.
class _RollupListKey {
  _RollupListKey(Iterable<Object?> values)
      : values = List<Object?>.unmodifiable(values);

  final List<Object?> values;

  @override
  bool operator ==(Object other) {
    if (other is! _RollupListKey || other.values.length != values.length) {
      return false;
    }
    for (var i = 0; i < values.length; i++) {
      if (values[i] != other.values[i]) return false;
    }
    return true;
  }

  @override
  int get hashCode => Object.hashAll(values);
}
