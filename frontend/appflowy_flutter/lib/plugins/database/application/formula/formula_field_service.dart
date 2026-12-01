import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/application/formula/formula_dependency_plan.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';

class FormulaFieldService {
  static const _metadataKey = ComputedFieldMetadata.formulaFieldsKey;

  static Future<FlowyResult<void, FlowyError>> save({
    required DatabaseController databaseController,
    required String fieldId,
    required String expression,
  }) async {
    final result = await ViewBackendService.updateViewExtra(
      viewId: databaseController.viewId,
      update: (extra) {
        final rawDefinitions = extra[_metadataKey];
        final definitions = rawDefinitions is Map
            ? Map<String, dynamic>.from(rawDefinitions)
            : <String, dynamic>{};
        definitions[fieldId] = expression;
        final rawRollups = extra[ComputedFieldMetadata.rollupFieldsKey];
        // Validate against the freshest available view metadata, not just
        // the open editor snapshot. Preserve the previous definition on error.
        FormulaDependencyPlan.forController(
          controller: databaseController,
          rootId: fieldId,
          expression: expression,
          formulaForField: (id) =>
              definitions.containsKey(id) ? '${definitions[id]}' : null,
          rollupForField: (id) => rawRollups is Map
              ? RollupDefinition.fromJson(rawRollups[id])
              : null,
        );
        extra[_metadataKey] = definitions;
        ComputedFieldMetadata.markCurrent(extra);
      },
    );

    return result.fold(
      (_) {
        databaseController.setFormulaField(fieldId, expression);
        return FlowyResult.success(null);
      },
      FlowyResult.failure,
    );
  }
}
