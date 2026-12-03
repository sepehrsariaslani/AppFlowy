import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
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

  test('Formula grouping, ordering and collapsed state survive reopen',
      () async {
    final context = await gridTest.makeDefaultTestGrid();
    var controller = context.databaseController;
    try {
      final checkboxId = context.fieldController.fieldInfos
          .firstWhere((field) => field.fieldType == FieldType.Checkbox)
          .id;
      final formulaField = (await FieldBackendService.createField(
        viewId: context.viewId,
        fieldName: 'Computed grouping',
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
        update: (extra) => ComputedFieldMetadata.read(extra).writeFormula(
          extra,
          fieldId: formulaField.id,
          expression: 'if(prop("$checkboxId"), 2, 10)',
        ),
      ))
          .getOrThrow();

      await controller.dispose();
      final savedView =
          (await ViewBackendService.getView(context.viewId)).getOrThrow();
      controller = DatabaseController(view: savedView);
      (await controller.open()).getOrThrow();
      (await controller.saveComputedSort(
        DatabaseSort(
          sortId: 'formula-sort',
          fieldId: formulaField.id,
          condition: SortConditionPB.Descending,
        ),
      ))
          .getOrThrow();
      (await controller.setComputedGroupByField(formulaField.id)).getOrThrow();

      await _waitForGroups(controller, yesRow.id, noRow.id);
      expect(controller.computedGroups.map((group) => group.name), ['10', '2']);
      expect(
        controller.computedGroups.first.rows.map((row) => row.id),
        contains(noRow.id),
      );
      expect(
        controller.computedGroups.last.rows.map((row) => row.id),
        contains(yesRow.id),
      );
      final groupId = controller.computedGroups.last.id;
      await controller.setComputedGroupCollapsed(groupId, collapsed: true);
      expect(controller.isComputedGroupCollapsed(groupId), isTrue);

      await controller.dispose();
      final reopenedView =
          (await ViewBackendService.getView(context.viewId)).getOrThrow();
      controller = DatabaseController(view: reopenedView);
      (await controller.open()).getOrThrow();
      await _waitForGroups(controller, yesRow.id, noRow.id);
      expect(controller.computedGroupFieldId, formulaField.id);
      expect(
        controller.fieldController.computedSorts.single.condition,
        SortConditionPB.Descending,
      );
      expect(controller.computedGroups.map((group) => group.name), ['10', '2']);
      expect(controller.computedGroups.last.id, groupId);
      expect(controller.isComputedGroupCollapsed(groupId), isTrue);

      (await CellBackendService.updateCell(
        viewId: context.viewId,
        cellContext: CellContext(fieldId: checkboxId, rowId: noRow.id),
        data: 'Yes',
      ))
          .getOrThrow();
      for (var i = 0; i < 80; i++) {
        if (controller.computedGroups.any(
          (group) =>
              group.name == '2' &&
              group.rows.any((row) => row.id == yesRow.id) &&
              group.rows.any((row) => row.id == noRow.id),
        )) {
          break;
        }
        await Future<void>.delayed(const Duration(milliseconds: 100));
      }
      final updatedGroup = controller.computedGroups.singleWhere(
        (group) => group.id == groupId,
      );
      expect(
        updatedGroup.rows.map((row) => row.id),
        containsAll([yesRow.id, noRow.id]),
      );
      expect(controller.isComputedGroupCollapsed(groupId), isTrue);
    } finally {
      await controller.dispose();
    }
  });
}

Future<void> _waitForGroups(
  DatabaseController controller,
  String yesId,
  String noId,
) async {
  for (var i = 0; i < 80; i++) {
    final groups = controller.computedGroups;
    if (!controller.computedQueryLoading &&
        groups.length == 2 &&
        groups.any((group) => group.rows.any((row) => row.id == yesId)) &&
        groups.any((group) => group.rows.any((row) => row.id == noId))) {
      return;
    }
    await Future<void>.delayed(const Duration(milliseconds: 100));
  }
  fail('Groups did not load: ${controller.computedQueryError}');
}
