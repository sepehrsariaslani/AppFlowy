import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/formula/formula_field_service.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/plugins/database/widgets/formula/formula_editor_dialog.dart';
import 'package:appflowy/plugins/database/widgets/formula/rollup_editor_dialog.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

/// Open the real computed-property editor without requiring a data row.
Future<void> editComputedField({
  required BuildContext context,
  required DatabaseController controller,
  required String fieldId,
}) async {
  final viewId = controller.viewId;
  if (!await canWriteView(viewId) || !context.mounted) return;
  final field = controller.fieldController.getField(fieldId);
  if (field == null || field.isPrimary) return;
  final formula = controller.formulaForField(fieldId);
  final rollup = controller.rollupForField(fieldId);
  String? newName;
  try {
    if (formula != null) {
      final draft = await showFormulaEditorDialog(
        context: context,
        databaseController: controller,
        initialFieldId: fieldId,
        initialName: field.name,
        initialExpression: formula,
        onSave: (draft) async {
          if (!context.mounted || !await canWriteView(viewId)) {
            return 'databaseFormulaGraph.writeAccessDenied'.tr();
          }
          if (!context.mounted ||
              controller.formulaForField(fieldId) != formula ||
              controller.fieldController.getField(fieldId) == null) {
            return 'databaseFormulaGraph.relatedSchemaChanged'.tr();
          }
          final saved = await FormulaFieldService.save(
            databaseController: controller,
            fieldId: fieldId,
            expression: draft.expression,
          );
          if (!saved.isFailure) return null;
          final message = saved.getFailure().msg;
          return message.trim().isEmpty
              ? 'notionParity.saveFailed'.tr()
              : message;
        },
      );
      if (draft == null || !context.mounted) return;
      if (!await canWriteView(viewId) ||
          !context.mounted ||
          controller.formulaForField(fieldId) != draft.expression ||
          controller.fieldController.getField(fieldId) == null) {
        return;
      }
      newName = draft.name;
    } else if (rollup != null) {
      final draft = await showRollupEditorDialog(
        context: context,
        databaseController: controller,
        initialFieldId: fieldId,
        initialName: field.name,
        initialDefinition: rollup,
        onSave: (draft) async {
          if (!context.mounted || !await canWriteView(viewId)) {
            return 'databaseFormulaGraph.writeAccessDenied'.tr();
          }
          if (!context.mounted ||
              controller.rollupForField(fieldId) != rollup ||
              controller.fieldController.getField(fieldId) == null) {
            return 'databaseFormulaGraph.relatedSchemaChanged'.tr();
          }
          final saved = await RollupFieldService.save(
            databaseController: controller,
            fieldId: fieldId,
            definition: draft.definition,
          );
          if (!saved.isFailure) return null;
          final message = saved.getFailure().msg;
          return message.trim().isEmpty
              ? 'notionParity.saveFailed'.tr()
              : message;
        },
      );
      if (draft == null || !context.mounted) return;
      final savedRollup = controller.rollupForField(fieldId);
      if (!await canWriteView(viewId) ||
          !context.mounted ||
          savedRollup == null ||
          savedRollup.relationFieldId != draft.definition.relationFieldId ||
          savedRollup.targetFieldId != draft.definition.targetFieldId ||
          savedRollup.aggregation != draft.definition.aggregation ||
          controller.fieldController.getField(fieldId) == null) {
        return;
      }
      newName = draft.name;
    }
    if (newName != null && newName != field.name) {
      if (!await canWriteView(viewId) ||
          !context.mounted ||
          controller.fieldController.getField(fieldId)?.name != field.name) {
        if (context.mounted) {
          ScaffoldMessenger.maybeOf(context)?.showSnackBar(
            SnackBar(
              content: Text('databaseFormulaGraph.renameAfterSaveFailed'.tr()),
            ),
          );
        }
        return;
      }
      final renamed =
          await FieldBackendService(viewId: viewId, fieldId: fieldId)
              .updateField(name: newName);
      if (renamed.isFailure && context.mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          SnackBar(
            content: Text('databaseFormulaGraph.renameAfterSaveFailed'.tr()),
          ),
        );
      }
    }
  } catch (_) {
    if (context.mounted) {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(
        SnackBar(content: Text('notionParity.saveFailed'.tr())),
      );
    }
  }
}
