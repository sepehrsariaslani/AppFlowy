import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/application/formula/formula_dependency_plan.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';

class FormulaFieldService {
  static Future<FlowyResult<void, FlowyError>> save({
    required DatabaseController databaseController,
    required String fieldId,
    required String expression,
  }) =>
      RollupFieldService.writeComputedDefinition(
        databaseController: databaseController,
        fieldId: fieldId,
        update: (extra) {
          final definitions = ComputedFieldMetadata.read(extra);
          // Validate against the freshest source view metadata. The shared
          // write path also checks sibling definitions before committing.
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
        onSaved: () => databaseController.setFormulaField(fieldId, expression),
      );
}
