import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:flutter/foundation.dart';

class BulkCellValues {
  static const maxRows = 1000;

  static bool supports(FieldType type) =>
      type == FieldType.RichText || type == FieldType.Number ||
      type == FieldType.Checkbox || type == FieldType.URL || isSelect(type);

  static bool isSelect(FieldType type) =>
      type == FieldType.SingleSelect || type == FieldType.MultiSelect;

  static List<SelectOptionPB> options(FieldPB field) {
    if (field.fieldType == FieldType.SingleSelect) {
      return SingleSelectTypeOptionPB.fromBuffer(field.typeOptionData).options;
    }
    if (field.fieldType == FieldType.MultiSelect) {
      return MultiSelectTypeOptionPB.fromBuffer(field.typeOptionData).options;
    }
    return const [];
  }

  static String? encodeSelect(FieldPB field, String mode, Set<String> ids) {
    if (!isSelect(field.fieldType) || !['replace', 'add', 'remove'].contains(mode) ||
        (field.fieldType == FieldType.SingleSelect && (mode != 'replace' || ids.length > 1)) ||
        (mode != 'replace' && ids.isEmpty)) return null;
    final known = options(field).map((option) => option.id).toSet();
    if (ids.any((id) => id.isEmpty || !known.contains(id))) return null;
    return jsonEncode({'mode': mode, 'ids': ids.toList()});
  }

  /// Null means invalid; an empty string explicitly clears a text/URL cell.
  static String? encode(FieldType type, String input, {bool checked = false}) {
    if (type == FieldType.Checkbox) return checked ? 'Yes' : 'No';
    if (type == FieldType.RichText) return input;
    if (type == FieldType.Number) {
      final normalized = String.fromCharCodes(input.trim().runes.map((r) {
        if (r >= 0x06f0 && r <= 0x06f9) return r - 0x06f0 + 48;
        if (r >= 0x0660 && r <= 0x0669) return r - 0x0660 + 48;
        if (r == 0x066b) return 46;
        return r;
      }));
      if (normalized.isEmpty) return '';
      final number = double.tryParse(normalized);
      return number != null && number.isFinite ? normalized : null;
    }
    if (type == FieldType.URL) {
      final value = input.trim();
      if (value.isEmpty) return '';
      final uri = Uri.tryParse(value);
      return uri != null && uri.hasAuthority && uri.host.isNotEmpty &&
          uri.userInfo.isEmpty && !RegExp(r'\s').hasMatch(value) &&
          (uri.scheme == 'https' || uri.scheme == 'http') ? value : null;
    }
    return null;
  }

  static bool sameSelection(Set<String> before, Set<String> now) =>
      before.length == now.length && before.containsAll(now);

  static bool supportsField(FieldPB field, Set<String> computed) =>
      supports(field.fieldType) && !computed.contains(field.id);
}

class BulkCellService {
  /// Refresh authorization and metadata instead of trusting an old dialog.
  static Future<List<FieldPB>> editableFields(String viewId) async {
    final view = (await ViewBackendService.getView(viewId)).getOrThrow();
    if (view.isLocked) throw StateError('Locked view');
    final access = (await RustPageAccessLevelRepositoryImpl().getAccessLevel(
      viewId, failOnLookupError: true,
    )).getOrThrow();
    if (access != ShareAccessLevel.fullAccess &&
        access != ShareAccessLevel.readAndWrite) {
      throw StateError('Read-only view');
    }
    final metadata = view.extra.isEmpty ? <String, dynamic>{} : jsonDecode(view.extra);
    final computed = ComputedFieldMetadata.computedFieldIds(metadata);
    final fields = (await FieldBackendService.getFields(viewId: viewId)).getOrThrow();
    return fields.where((field) => BulkCellValues.supportsField(field, computed)).toList();
  }

  static Future<BulkCellUpdateResultPB> apply({
    required String viewId,
    required FieldPB field,
    required Set<String> rowIds,
    required String value,
    required bool Function() stillValid,
  }) async {
    if (rowIds.isEmpty || rowIds.length > BulkCellValues.maxRows ||
        rowIds.any((id) => id.isEmpty)) throw ArgumentError('Invalid row selection');
    final fields = await editableFields(viewId);
    final fresh = fields.where((f) => f.id == field.id).firstOrNull;
    if (fresh == null || fresh.fieldType != field.fieldType ||
        fresh.name != field.name ||
        !listEquals(fresh.typeOptionData, field.typeOptionData) || !stillValid()) {
      throw StateError('Selection or field changed');
    }
    return (await DatabaseEventBulkUpdateCells(BulkCellUpdatePB()
      ..viewId = viewId
      ..fieldId = field.id
      ..rowIds.addAll(rowIds)
      ..cellChangeset = value).send()).getOrThrow();
  }
}
