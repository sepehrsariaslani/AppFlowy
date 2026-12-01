import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/application/formula/formula_dependency_plan.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';

class FormulaFieldService {
  static Future<FlowyResult<void, FlowyError>> save({
    required DatabaseController databaseController,
    required String fieldId,
    required String expression,
  }) async {
    final result = await ViewBackendService.updateViewExtra(
      viewId: databaseController.viewId,
      update: (extra) {
        final definitions = ComputedFieldMetadata.read(extra);
        // Validate against the freshest available view metadata, not just
        // the open editor snapshot. Preserve the previous definition on error.
        FormulaDependencyPlan.forController(
          controller: databaseController,
          rootId: fieldId,
          expression: expression,
          formulaForField: (id) =>
              id == fieldId ? expression : definitions.formulas[id],
          rollupForField: (id) => definitions.rollups[id],
        );
        definitions.writeFormula(
          extra,
          fieldId: fieldId,
          expression: expression,
        );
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
