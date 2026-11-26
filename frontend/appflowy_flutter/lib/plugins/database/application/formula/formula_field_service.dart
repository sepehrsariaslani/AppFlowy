import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';

class FormulaFieldService {
  static const _metadataKey = 'databaseFormulaFields';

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
        extra[_metadataKey] = definitions;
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
