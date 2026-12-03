import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/filter_entities.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

import 'util.dart';

void main() {
  late AppFlowyGridTest gridTest;

  setUpAll(() async {
    gridTest = await AppFlowyGridTest.ensureInitialized();
  });

  test('Formula date range start and end filters survive view reopen',
      () async {
    final context = await gridTest.makeDefaultTestGrid();
    var controller = context.databaseController;
    try {
      final checkboxId = context.fieldController.fieldInfos
          .firstWhere((field) => field.fieldType == FieldType.Checkbox)
          .id;
      final formulaField = (await FieldBackendService.createField(
        viewId: context.viewId,
        fieldName: 'Computed range',
      ))
          .getOrThrow();
      final firstRow =
          (await RowBackendService.createRow(viewId: context.viewId))
              .getOrThrow();
      final secondRow =
          (await RowBackendService.createRow(viewId: context.viewId))
              .getOrThrow();
      (await CellBackendService.updateCell(
        viewId: context.viewId,
        cellContext: CellContext(fieldId: checkboxId, rowId: firstRow.id),
        data: 'Yes',
      ))
          .getOrThrow();
      (await CellBackendService.updateCell(
        viewId: context.viewId,
        cellContext: CellContext(fieldId: checkboxId, rowId: secondRow.id),
        data: 'No',
      ))
          .getOrThrow();
      (await ViewBackendService.updateViewExtra(
        viewId: context.viewId,
        update: (extra) => ComputedFieldMetadata.read(extra).writeFormula(
          extra,
          fieldId: formulaField.id,
          expression: 'if(prop("$checkboxId"), '
              'dateRange(parseDate("2026-01-02"), parseDate("2026-01-08")), '
              'dateRange(parseDate("2026-01-03"), parseDate("2026-01-05")))',
        ),
      ))
          .getOrThrow();

      await controller.dispose();
      var view =
          (await ViewBackendService.getView(context.viewId)).getOrThrow();
      controller = DatabaseController(view: view);
      (await controller.open()).getOrThrow();
      expect(
        controller.computedScalarQueryType(formulaField.id),
        FieldType.DateTime,
      );

      Future<void> saveFilter(
        DateFilterConditionPB condition, {
        DateTime? start,
        DateTime? end,
        DateTime? timestamp,
      }) async {
        (await controller.saveComputedFilter(
          DateTimeFilter(
            filterId: 'range-filter',
            fieldId: formulaField.id,
            fieldType: FieldType.DateTime,
            condition: condition,
            start: start,
            end: end,
            timestamp: timestamp,
          ),
        ))
            .getOrThrow();
      }

      await saveFilter(
        DateFilterConditionPB.DateStartsBetween,
        start: DateTime(2026, 1, 2),
        end: DateTime(2026, 1, 2),
      );
      await _waitForRows(
        controller,
        present: [firstRow.id],
        absent: [secondRow.id],
      );
      await saveFilter(
        DateFilterConditionPB.DateEndsBetween,
        start: DateTime(2026, 1, 5),
        end: DateTime(2026, 1, 5),
      );
      await _waitForRows(
        controller,
        present: [secondRow.id],
        absent: [firstRow.id],
      );

      await controller.dispose();
      view = (await ViewBackendService.getView(context.viewId)).getOrThrow();
      controller = DatabaseController(view: view);
      (await controller.open()).getOrThrow();
      await _waitForRows(
        controller,
        present: [secondRow.id],
        absent: [firstRow.id],
      );
      final restored =
          controller.fieldController.computedFilters.single as DateTimeFilter;
      expect(restored.condition, DateFilterConditionPB.DateEndsBetween);
      expect(restored.start, DateTime(2026, 1, 5));
      expect(restored.end, DateTime(2026, 1, 5));

      await saveFilter(
        DateFilterConditionPB.DateEndsOnOrAfter,
        timestamp: DateTime(2026, 1, 8),
      );
      await _waitForRows(
        controller,
        present: [firstRow.id],
        absent: [secondRow.id],
      );
      (await CellBackendService.updateCell(
        viewId: context.viewId,
        cellContext: CellContext(fieldId: checkboxId, rowId: secondRow.id),
        data: 'Yes',
      ))
          .getOrThrow();
      await _waitForRows(
        controller,
        present: [firstRow.id, secondRow.id],
        absent: [],
      );
    } finally {
      await controller.dispose();
    }
  });
}

Future<void> _waitForRows(
  DatabaseController controller, {
  required List<String> present,
  required List<String> absent,
}) async {
  for (var i = 0; i < 80; i++) {
    final ids = controller.rowCache.rowInfos.map((row) => row.rowId).toSet();
    if (!controller.computedQueryLoading &&
        controller.computedQueryError == null &&
        present.every(ids.contains) &&
        absent.every((id) => !ids.contains(id))) {
      return;
    }
    await Future<void>.delayed(const Duration(milliseconds: 100));
  }
  fail('Unexpected filtered rows: ${controller.computedQueryError}');
}
