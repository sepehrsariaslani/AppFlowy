import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/forms/form_configuration_metadata.dart';
import 'package:appflowy/plugins/database/forms/form_linked_source_guard.dart';
import 'package:appflowy/plugins/database/forms/form_report_values.dart';
import 'package:appflowy/plugins/database/forms/form_response_receipts.dart';
import 'package:appflowy/plugins/database/forms/form_submission_session.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';

class FormReportQuestion {
  const FormReportQuestion(this.id, this.title, this.type, this.signature);
  final String id;
  final String title;
  final FieldType type;
  final String signature;
}

class FormReportScope {
  const FormReportScope(this.extra, this.questions, this.receipts);
  final String extra;
  final List<FormReportQuestion> questions;
  final List<FormResponseReceipt> receipts;
  bool matches(FormReportScope other) =>
      extra == other.extra &&
      jsonEncode(questions.map((q) => [q.id, q.title, q.signature]).toList()) ==
          jsonEncode(other.questions.map((q) => [q.id, q.title, q.signature]).toList()) &&
      jsonEncode(receipts.map((r) => r.rowId).toList()) ==
          jsonEncode(other.receipts.map((r) => r.rowId).toList());
}

class FormReportResponse {
  const FormReportResponse(this.receipt, this.values);
  final FormResponseReceipt receipt;
  final Map<String, FormReportValue> values;
}

class FormReportSnapshot {
  const FormReportSnapshot(this.questions, this.responses);
  final List<FormReportQuestion> questions;
  final List<FormReportResponse> responses;
}

class FormReportTooLarge implements Exception {}

class FormQuestionReportService {
  FormQuestionReportService(this.viewId);
  final String viewId;
  final _access = RustPageAccessLevelRepositoryImpl();
  late final Future<FormSubmissionSession?> _session = FormSubmissionSession.capture();

  Future<void> authorize() async {
    final session = await _session;
    if (session == null || !await session.isCurrent() || !await _access.canReadPage(viewId)) {
      throw StateError('Report access unavailable');
    }
    final view = await ViewBackendService.getView(viewId);
    if (view.isFailure || !await canUseFormSource(view.getOrThrow(), write: false)) {
      throw StateError('Linked source access unavailable');
    }
  }

  /// Read only the receipt IDs that are present in the native view query.
  Future<FormReportScope> loadScope() async {
    await authorize();
    final before = await ViewBackendService.getView(viewId);
    if (before.isFailure) throw StateError('View unavailable');
    if (!await canUseFormSource(before.getOrThrow(), write: false)) throw StateError('Linked source unavailable');
    final extra = before.getOrThrow().extra;
    final form = readDatabaseFormMetadata(extra);
    if (form == null) throw StateError('Form is not configured');
    final computed = ComputedFieldMetadata.readViewExtra(extra);
    if (!computed.isReadable) throw StateError('Computed fields unavailable');
    final decoded = jsonDecode(extra);
    if (decoded is! Map) throw const FormatException('Invalid view metadata');
    final index = FormResponseReceipts.read(decoded, viewId: viewId);
    final backend = DatabaseViewBackendService(viewId: viewId);
    final fields = await backend.getFields();
    final rows = await backend.getReportRows();
    if (fields.isFailure || rows.isFailure) throw StateError('Report source unavailable');
    final byId = {for (final field in fields.getOrThrow()) field.id: field};
    final questions = <FormReportQuestion>[];
    for (final saved in form['fields'] as List) {
      if (saved['visible'] == false) continue;
      final field = byId[saved['id']];
      if (field == null || !formReportFieldTypes.contains(field.fieldType) ||
          computed.definitions!.fieldIds.contains(field.id)) {
        continue;
      }
      final title = (saved['title'] ?? saved['question_title'])?.toString().trim() ?? '';
      questions.add(FormReportQuestion(
        field.id, title.isEmpty ? field.name : title,
        field.fieldType, base64Encode(field.writeToBuffer()),
      ),);
    }
    final after = await ViewBackendService.getView(viewId);
    if (after.isFailure || after.getOrThrow().extra != extra) {
      throw StateError('Form changed during reporting');
    }
    await authorize();
    if (!await canUseFormSource(after.getOrThrow(), write: false)) throw StateError('Linked source changed');
    return FormReportScope(
      extra, List.unmodifiable(questions),
      List.unmodifiable(index.matchingRows(rows.getOrThrow().items.map((r) => r.id))),
    );
  }

  Future<FormReportSnapshot> load({
    required FormReportScope scope,
    required Set<String> questionIds,
    required String yes,
    required String no,
    required bool Function() active,
  }) async {
    if (!active()) throw StateError('Cancelled');
    final fresh = await loadScope();
    if (!scope.matches(fresh)) throw StateError('Report source changed');
    final questions = fresh.questions.where((q) => questionIds.contains(q.id)).toList();
    if (questions.isEmpty || questions.length != questionIds.length) {
      throw StateError('Question changed');
    }
    if (fresh.receipts.length * questions.length > formReportMaxCells) {
      throw FormReportTooLarge();
    }
    final responses = <FormReportResponse>[];
    var reads = 0;
    for (final receipt in fresh.receipts) {
      final values = <String, FormReportValue>{};
      for (var start = 0; start < questions.length; start += 8) {
        if (!active()) throw StateError('Cancelled');
        if (reads % 32 == 0 || reads % 32 + 8 >= 32) await authorize();
        if (!active()) throw StateError('Cancelled');
        final batch = questions.skip(start).take(8).toList();
        final entries = await Future.wait(batch.map((question) async {
          final result = await CellBackendService.getCell(
            viewId: viewId,
            cellContext: CellContext(fieldId: question.id, rowId: receipt.rowId),
          );
          if (result.isFailure) throw StateError('Cell unavailable');
          final cell = result.getOrThrow();
          if (cell.fieldId != question.id || cell.rowId != receipt.rowId ||
              (cell.hasFieldType() && cell.fieldType != question.type) ||
              (!cell.hasFieldType() && cell.data.isNotEmpty)) {
            throw StateError('Cell changed');
          }
          return MapEntry(question.id, decodeFormReportValue(
            question.type, cell.data, yes: yes, no: no,
          ),);
        }),);
        reads += batch.length;
        values.addEntries(entries);
      }
      responses.add(FormReportResponse(receipt, Map.unmodifiable(values)));
    }
    if (!active()) throw StateError('Cancelled');
    final after = await loadScope();
    if (!fresh.matches(after) || !active()) throw StateError('Report scope changed');
    return FormReportSnapshot(List.unmodifiable(questions), List.unmodifiable(responses));
  }
}
