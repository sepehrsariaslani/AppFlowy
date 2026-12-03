import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/filter_entities.dart';
import 'package:appflowy/plugins/database/application/field/sort_entities.dart';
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

  test('Formula number and date filters select real rows after reopen',
      () async {
    final context = await gridTest.makeDefaultTestGrid();
    var controller = context.databaseController;
    try {
      final checkboxId = context.fieldController.fieldInfos
          .firstWhere((field) => field.fieldType == FieldType.Checkbox)
          .id;
      final numberField = (await FieldBackendService.createField(
        viewId: context.viewId,
        fieldName: 'Computed number',
      ))
          .getOrThrow();
      final dateField = (await FieldBackendService.createField(
        viewId: context.viewId,
        fieldName: 'Computed date',
      ))
          .getOrThrow();
      final yesRow = (await RowBackendService.createRow(viewId: context.viewId))
          .getOrThrow();
      final noRow = (await RowBackendService.createRow(viewId: context.viewId))
          .getOrThrow();
      (await CellBackendService.updateCell(
        viewId: context.viewId,
        cellContext: CellContext(fieldId: checkboxId, rowId: yesRow.id),
        data: 'Yes',
      ))
          .getOrThrow();
      (await CellBackendService.updateCell(
        viewId: context.viewId,
        cellContext: CellContext(fieldId: checkboxId, rowId: noRow.id),
        data: 'No',
      ))
          .getOrThrow();
      (await ViewBackendService.updateViewExtra(
        viewId: context.viewId,
        update: (extra) {
          final metadata = ComputedFieldMetadata.read(extra);
          metadata.writeFormula(
            extra,
            fieldId: numberField.id,
            expression: 'if(prop("$checkboxId"), 2, 10)',
          );
          metadata.writeFormula(
            extra,
            fieldId: dateField.id,
            expression: 'if(prop("$checkboxId"), parseDate("2026-01-02"), '
                'parseDate("2026-01-08"))',
          );
        },
      ))
          .getOrThrow();

      await controller.dispose();
      var view =
          (await ViewBackendService.getView(context.viewId)).getOrThrow();
      controller = DatabaseController(view: view);
      (await controller.open()).getOrThrow();
      expect(
        controller.computedScalarQueryType(numberField.id),
        FieldType.Number,
      );
      expect(
        controller.computedScalarQueryType(dateField.id),
        FieldType.DateTime,
      );
      (await controller.saveComputedFilter(
        NumberFilter(
          filterId: 'number-filter',
          fieldId: numberField.id,
          fieldType: FieldType.Number,
          condition: NumberFilterConditionPB.GreaterThanOrEqualTo,
          content: '5',
        ),
      ))
          .getOrThrow();
      await _waitForRows(controller, present: [noRow.id], absent: [yesRow.id]);
      (await controller.saveComputedFilter(
        DateTimeFilter(
          filterId: 'date-filter',
          fieldId: dateField.id,
          fieldType: FieldType.DateTime,
          condition: DateFilterConditionPB.DateStartsOn,
          timestamp: DateTime(2026, 1, 2),
        ),
      ))
          .getOrThrow();
      await _waitForRows(
        controller,
        present: [],
        absent: [yesRow.id, noRow.id],
      );
      (await controller.saveComputedFilter(
        DateTimeFilter(
          filterId: 'date-filter',
          fieldId: dateField.id,
          fieldType: FieldType.DateTime,
          condition: DateFilterConditionPB.DateStartsOn,
          timestamp: DateTime(2026, 1, 8),
        ),
      ))
          .getOrThrow();
      await _waitForRows(controller, present: [noRow.id], absent: [yesRow.id]);

      await controller.dispose();
      view = (await ViewBackendService.getView(context.viewId)).getOrThrow();
      controller = DatabaseController(view: view);
      (await controller.open()).getOrThrow();
      await _waitForRows(controller, present: [noRow.id], absent: [yesRow.id]);
      expect(controller.fieldController.computedFilters, hasLength(2));

      (await CellBackendService.updateCell(
        viewId: context.viewId,
        cellContext: CellContext(fieldId: checkboxId, rowId: noRow.id),
        data: 'Yes',
      ))
          .getOrThrow();
      await _waitForRows(
        controller,
        present: [],
        absent: [yesRow.id, noRow.id],
      );

      (await controller.deleteComputedFilter('number-filter')).getOrThrow();
      (await controller.saveComputedFilter(
        DateTimeFilter(
          filterId: 'date-filter',
          fieldId: dateField.id,
          fieldType: FieldType.DateTime,
          condition: DateFilterConditionPB.DateStartsOn,
          timestamp: DateTime(2026, 1, 2),
        ),
      ))
          .getOrThrow();
      await _waitForRows(
        controller,
        present: [yesRow.id, noRow.id],
        absent: [],
      );

      final concurrent = await Future.wait([
        controller.saveComputedFilter(
          NumberFilter(
            filterId: 'number-filter',
            fieldId: numberField.id,
            fieldType: FieldType.Number,
            condition: NumberFilterConditionPB.GreaterThanOrEqualTo,
            content: '5',
          ),
        ),
        controller.saveComputedFilter(
          DateTimeFilter(
            filterId: 'date-filter',
            fieldId: dateField.id,
            fieldType: FieldType.DateTime,
            condition: DateFilterConditionPB.DateStartsOn,
            timestamp: DateTime(2026, 1, 2),
          ),
        ),
        controller.saveComputedSort(
          DatabaseSort(
            sortId: 'number-sort',
            fieldId: numberField.id,
            condition: SortConditionPB.Descending,
          ),
        ),
      ]);
      for (final result in concurrent) {
        result.getOrThrow();
      }
      expect(
        controller.fieldController.computedFilters.map((f) => f.filterId),
        containsAll(['number-filter', 'date-filter']),
      );
      expect(
        controller.fieldController.computedSorts.single.sortId,
        'number-sort',
      );

      (await controller.saveComputedSort(
        DatabaseSort(
          sortId: 'date-sort',
          fieldId: dateField.id,
          condition: SortConditionPB.Ascending,
        ),
      ))
          .getOrThrow();
      final staleOrder =
          controller.fieldController.computedSorts.reversed.toList();
      final edits = await Future.wait([
        controller.saveComputedSort(
          DatabaseSort(
            sortId: 'number-sort',
            fieldId: numberField.id,
            condition: SortConditionPB.Ascending,
          ),
        ),
        controller.reorderComputedSorts(staleOrder),
      ]);
      for (final result in edits) {
        result.getOrThrow();
      }
      expect(
        controller.fieldController.computedSorts.map((s) => s.sortId),
        ['date-sort', 'number-sort'],
      );
      expect(
        controller.fieldController.computedSorts.last.condition,
        SortConditionPB.Ascending,
      );
      final additions = await Future.wait([
        controller.saveComputedSort(
          DatabaseSort(
            sortId: 'extra-sort',
            fieldId: numberField.id,
            condition: SortConditionPB.Descending,
          ),
        ),
        controller.reorderComputedSorts(staleOrder),
      ]);
      for (final result in additions) {
        result.getOrThrow();
      }
      expect(
        controller.fieldController.computedSorts.map((s) => s.sortId),
        ['date-sort', 'number-sort', 'extra-sort'],
      );
      final deletion = await Future.wait([
        controller.deleteComputedSort('number-sort'),
        controller.reorderComputedSorts(staleOrder),
      ]);
      for (final result in deletion) {
        result.getOrThrow();
      }
      expect(
        controller.fieldController.computedSorts.map((s) => s.sortId),
        ['date-sort', 'extra-sort'],
      );

      await controller.dispose();
      view = (await ViewBackendService.getView(context.viewId)).getOrThrow();
      controller = DatabaseController(view: view);
      (await controller.open()).getOrThrow();
      expect(
        controller.fieldController.computedFilters.map((f) => f.filterId),
        containsAll(['number-filter', 'date-filter']),
      );
      expect(
        controller.fieldController.computedSorts.map((s) => s.sortId),
        ['date-sort', 'extra-sort'],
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
