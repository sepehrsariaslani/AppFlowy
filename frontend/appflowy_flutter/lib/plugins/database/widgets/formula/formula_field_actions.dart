import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/plugins/database/application/formula/formula_field_service.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/widgets/formula/formula_editor_dialog.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

Future<void> createFormulaField({
  required BuildContext context,
  required String viewId,
}) async {
  final databaseController = context.read<GridBloc>().databaseController;
  final draft = await showFormulaEditorDialog(
    context: context,
    databaseController: databaseController,
  );
  if (draft == null || !context.mounted) return;
  if (!await canWriteView(viewId) || !context.mounted) return;

  final created = await FieldBackendService.createField(
    viewId: viewId,
    fieldName: draft.name,
  );
  final field = created.fold<FieldPB?>((value) => value, (error) {
    Log.error('Failed to create formula field: $error');
    return null;
  });
  if (field == null) {
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('ساخت ویژگی فرمولی انجام نشد.')),
      );
    }
    return;
  }

  final saved = await FormulaFieldService.save(
    databaseController: databaseController,
    fieldId: field.id,
    expression: draft.expression,
  );
  if (saved.isFailure) {
    await FieldBackendService.deleteField(viewId: viewId, fieldId: field.id);
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('ذخیرهٔ فرمول انجام نشد. دوباره تلاش کن.'),
        ),
      );
    }
    return;
  }
}
