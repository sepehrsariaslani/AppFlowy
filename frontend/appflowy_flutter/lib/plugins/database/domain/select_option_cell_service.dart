import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:nanoid/nanoid.dart';

import '../application/cell/cell_controller.dart';
import 'cell_service.dart';

class SelectOptionCellBackendService {
  SelectOptionCellBackendService({
    required this.viewId,
    required this.fieldId,
    required this.rowId,
  });

  final String viewId;
  final String fieldId;
  final String rowId;

  Future<FlowyResult<void, FlowyError>> create({
    required String name,
    SelectOptionColorPB? color,
    bool isSelected = true,
  }) {
    final option = SelectOptionPB()
      ..id = nanoid(4)
      ..name = name;
    if (color != null) {
      option.color = color;
    }

    final payload = RepeatedSelectOptionPayload()
      ..viewId = viewId
      ..fieldId = fieldId
      ..rowId = rowId
      ..items.add(option);

    return DatabaseEventInsertOrUpdateSelectOption(payload).send();
  }

  Future<FlowyResult<void, FlowyError>> update({
    required SelectOptionPB option,
  }) {
    final payload = RepeatedSelectOptionPayload()
      ..items.add(option)
      ..viewId = viewId
      ..fieldId = fieldId
      ..rowId = rowId;

    return DatabaseEventInsertOrUpdateSelectOption(payload).send();
  }

  Future<FlowyResult<void, FlowyError>> delete({
    required Iterable<SelectOptionPB> options,
  }) {
    final payload = RepeatedSelectOptionPayload()
      ..items.addAll(options)
      ..viewId = viewId
      ..fieldId = fieldId
      ..rowId = rowId;

    return DatabaseEventDeleteSelectOption(payload).send();
  }

  Future<FlowyResult<void, FlowyError>> select({
    required Iterable<String> optionIds,
  }) {
    final payload = SelectOptionCellChangesetPB()
      ..cellIdentifier = _cellIdentifier()
      ..insertOptionIds.addAll(optionIds);

    return DatabaseEventUpdateSelectOptionCell(payload).send();
  }

  Future<FlowyResult<void, FlowyError>> unselect({
    required Iterable<String> optionIds,
  }) {
    final payload = SelectOptionCellChangesetPB()
      ..cellIdentifier = _cellIdentifier()
      ..deleteOptionIds.addAll(optionIds);

    return DatabaseEventUpdateSelectOptionCell(payload).send();
  }

  /// Replaces the cell's selected option IDs using one backend changeset.
  ///
  /// The current selection is read immediately before building the delta so
  /// the action does not use a selection captured when its editor was opened.
  /// The backend applies the delta as one operation; exact replacement during
  /// a concurrent edit still requires a backend revision check.
  Future<FlowyResult<void, FlowyError>> replaceSelection({
    required Iterable<String> optionIds,
  }) async {
    final latest = await CellBackendService.getCell(
      viewId: viewId,
      cellContext: CellContext(fieldId: fieldId, rowId: rowId),
    );
    if (latest.isFailure) {
      return FlowyResult<void, FlowyError>.failure(latest.getFailure());
    }

    final cell = latest.getOrThrow();
    final currentIds = cell.data.isEmpty
        ? <String>{}
        : SelectOptionCellDataPB.fromBuffer(cell.data)
            .selectOptions
            .map((option) => option.id)
            .where((id) => id.isNotEmpty)
            .toSet();
    final requestedIds = optionIds.where((id) => id.isNotEmpty).toSet();
    final payload = SelectOptionCellChangesetPB()
      ..cellIdentifier = _cellIdentifier()
      ..insertOptionIds.addAll(requestedIds.difference(currentIds))
      ..deleteOptionIds.addAll(currentIds.difference(requestedIds));

    return DatabaseEventUpdateSelectOptionCell(payload).send();
  }

  CellIdPB _cellIdentifier() {
    return CellIdPB()
      ..viewId = viewId
      ..fieldId = fieldId
      ..rowId = rowId;
  }
}
