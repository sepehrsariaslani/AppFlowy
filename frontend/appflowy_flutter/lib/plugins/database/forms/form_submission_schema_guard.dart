import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/domain/filter_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';

enum FormSubmissionSchemaFailure { filtered, changed, unavailable }

/// Compare only the question schema, not cell values. Native createRow
/// populates cells from active filters, including questions that were not
/// answered. Until a dedicated server submission event exists, reject such
/// views rather than inventing responses or silently filling hidden fields.
class FormSubmissionSchemaGuard {
  FormSubmissionSchemaGuard({
    required this.viewId,
    required Iterable<FieldPB> fields,
  }) : _expected = {
          for (final field in fields) field.id: FieldPB.fromBuffer(field.writeToBuffer()),
        };

  final String viewId;
  final Map<String, FieldPB> _expected;

  bool matches(Iterable<FieldPB> current) {
    final byId = {for (final field in current) field.id: field};
    return _expected.isNotEmpty && _expected.entries.every((entry) {
      final actual = byId[entry.key];
      return actual != null && actual == entry.value;
    });
  }

  Future<FormSubmissionSchemaFailure?> check() async {
    try {
      final filters = await FilterBackendService(viewId: viewId).getAllFilters();
      if (filters.isFailure) return FormSubmissionSchemaFailure.unavailable;
      if (filters.getOrThrow().isNotEmpty) return FormSubmissionSchemaFailure.filtered;
      final fields = await DatabaseViewBackendService(viewId: viewId).getFields();
      if (fields.isFailure) return FormSubmissionSchemaFailure.unavailable;
      return matches(fields.getOrThrow()) ? null : FormSubmissionSchemaFailure.changed;
    } catch (_) {
      return FormSubmissionSchemaFailure.unavailable;
    }
  }
}
