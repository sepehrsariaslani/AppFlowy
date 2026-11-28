import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/widgets/formula/rollup_editor_dialog.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

Future<void> createRollupField({
  required BuildContext context,
  required String viewId,
  DatabaseController? controller,
}) async {
  final databaseController = controller ?? context.read<GridBloc>().databaseController;
  if (databaseController.viewId != viewId) return;
  final draft = await showRollupEditorDialog(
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
    Log.error('Failed to create Rollup field: $error');
    return null;
  });
  if (field == null) {
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('ساخت ویژگی Rollup انجام نشد.')),
      );
    }
    return;
  }

  final saved = await RollupFieldService.save(
    databaseController: databaseController,
    fieldId: field.id,
    definition: draft.definition,
  );
  if (saved.isFailure) {
    await FieldBackendService.deleteField(viewId: viewId, fieldId: field.id);
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('ذخیرهٔ Rollup انجام نشد. دوباره تلاش کن.'),
        ),
      );
    }
  }
}
