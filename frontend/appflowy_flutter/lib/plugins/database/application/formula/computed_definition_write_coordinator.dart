import 'dart:convert';

import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/application/formula/related_computed_schema.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';

typedef ComputedExtraCasUpdate = Future<FlowyResult<void, FlowyError>>
    Function({
  required String viewId,
  required void Function(Map<String, dynamic>) update,
});

/// Coordinates a computed-property write without owning transport or access
/// policy. Production callers provide the guarded read and CAS operations;
/// tests can exercise their ordering with deterministic snapshots.
class ComputedDefinitionWriteCoordinator {
  ComputedDefinitionWriteCoordinator({required this.writeQueue});

  final ComputedDefinitionWriteQueue writeQueue;

  Future<FlowyResult<void, FlowyError>> write({
    required String viewId,
    required String fieldId,
    required Future<void> Function() requireWritable,
    required Future<String> Function(String viewId) databaseIdForView,
    required Future<RelatedComputedSchema> Function({
      required String databaseId,
      required String anchorViewId,
    }) readSchema,
    required Future<List<FieldPB>> Function(String viewId) readFields,
    required String? Function(String fieldId) formulaForField,
    required RollupDefinition? Function(String fieldId) rollupForField,
    Future<String?> Function()? validate,
    required void Function(Map<String, dynamic>) update,
    required ComputedExtraCasUpdate updateViewExtra,
    required void Function() onSaved,
  }) async {
    Never changed() => throw FormatException(
          'databaseFormulaGraph.relatedSchemaChanged'.tr(),
        );

    Future<void> validateDefinition() async {
      if (validate == null) return;
      final error = await validate();
      if (error != null) throw FormatException(error);
    }

    try {
      await requireWritable();
      final databaseId = await databaseIdForView(viewId);
      return await writeQueue.run<FlowyResult<void, FlowyError>>(
        databaseId,
        () async {
          await requireWritable();
          if (await databaseIdForView(viewId) != databaseId) changed();

          final source = await readSchema(
            databaseId: databaseId,
            anchorViewId: viewId,
          );
          final raw = source.viewExtras[viewId];
          if (raw == null) changed();
          final definitions =
              ComputedFieldMetadata.readViewExtra(raw).definitions!;
          if (definitions.formulas[fieldId] != formulaForField(fieldId) ||
              !const DeepCollectionEquality().equals(
                definitions.rollups[fieldId]?.toJson(),
                rollupForField(fieldId)?.toJson(),
              )) {
            changed();
          }

          final fields = await readFields(viewId);
          final field =
              fields.where((field) => field.id == fieldId).firstOrNull;
          if (field == null ||
              field.isPrimary ||
              field.fieldType != FieldType.RichText) {
            changed();
          }

          await validateDefinition();

          // Check conflicts before attempting the backend CAS. This produces
          // a useful validation error and leaves all sibling views untouched.
          final preview = raw.isEmpty
              ? <String, dynamic>{}
              : Map<String, dynamic>.from(jsonDecode(raw) as Map);
          source.applyViewUpdate(
            viewId: viewId,
            extra: preview,
            update: update,
          );

          await requireWritable();
          final fresh = await readSchema(
            databaseId: databaseId,
            anchorViewId: viewId,
          );
          if (!source.sameSnapshot(fresh)) changed();
          final freshFields = await readFields(viewId);
          _requireSameFields(fields, freshFields, [fieldId]);

          // Relation and destination fields may change while linked metadata
          // is being read. Revalidate as close to CAS as the client permits.
          await validateDefinition();
          await requireWritable();

          final result = await updateViewExtra(
            viewId: viewId,
            update: (extra) => fresh.applyViewUpdate(
              viewId: viewId,
              extra: extra,
              update: update,
            ),
          );
          return result.fold(
            (_) {
              onSaved();
              return FlowyResult<void, FlowyError>.success(null);
            },
            FlowyResult<void, FlowyError>.failure,
          );
        },
      );
    } on FormatException catch (error) {
      return FlowyResult.failure(FlowyError(msg: error.message.toString()));
    } catch (_) {
      return FlowyResult.failure(
        FlowyError(msg: 'databaseFormulaGraph.relatedReadFailed'.tr()),
      );
    }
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
            before.typeOptionData,
            after.typeOptionData,
          )) {
        throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
      }
    }
  }
}
