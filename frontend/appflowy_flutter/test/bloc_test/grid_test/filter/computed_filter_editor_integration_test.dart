import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/filter_entities.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/plugins/database/grid/application/filter/filter_editor_bloc.dart';
import 'package:appflowy/plugins/database/grid/application/sort/sort_editor_bloc.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

import '../util.dart';

void main() {
  late AppFlowyGridTest gridTest;

  setUpAll(() async {
    gridTest = await AppFlowyGridTest.ensureInitialized();
  });

  test('Formula number and date filters survive editor save and view reopen',
      () async {
    final context = await gridTest.makeDefaultTestGrid();
    DatabaseController activeController = context.databaseController;
    FilterEditorBloc? filterBloc;
    SortEditorBloc? sortBloc;
    var originalControllerDisposed = false;

    try {
      final numberFormulaFieldId = context.fieldController.fieldInfos
          .firstWhere((field) => field.fieldType == FieldType.RichText)
          .id;
      final dateFieldResult = await FieldBackendService.createField(
        viewId: context.viewId,
        fieldName: 'Formula date',
      );
      final dateFormulaField = dateFieldResult.fold(
        (field) => field,
        (error) => throw StateError(error.msg),
      );
      await gridResponseFuture();

      final definitionsResult = await ViewBackendService.updateViewExtra(
        viewId: context.viewId,
        update: (extra) {
          final definitions = ComputedFieldMetadata.read(extra);
          definitions.writeFormula(
            extra,
            fieldId: numberFormulaFieldId,
            expression: '1 + 1',
          );
          definitions.writeFormula(
            extra,
            fieldId: dateFormulaField.id,
            expression: 'today()',
          );
        },
      );
      definitionsResult.fold(
        (_) {},
        (error) => throw StateError(error.msg),
      );

      await context.databaseController.dispose();
      originalControllerDisposed = true;
      final savedView = await ViewBackendService.getView(context.viewId).then(
        (result) => result.fold(
          (view) => view,
          (error) => throw StateError(error.msg),
        ),
      );
      activeController = DatabaseController(view: savedView);
      final openResult = await activeController.open();
      openResult.fold(
        (_) {},
        (error) => throw StateError(error.msg),
      );

      final controller = activeController;
      final editor = filterBloc = FilterEditorBloc(
        viewId: context.viewId,
        fieldController: controller.fieldController,
        databaseController: controller,
      );
      expect(
        controller.computedScalarQueryType(numberFormulaFieldId),
        FieldType.Number,
      );
      expect(
        controller.computedScalarQueryType(dateFormulaField.id),
        FieldType.DateTime,
      );

      editor.add(
        FilterEditorEvent.createFilter(
          editor.state.fields.firstWhere(
            (field) => field.id == numberFormulaFieldId,
          ),
        ),
      );
      await gridResponseFuture();
      editor.add(
        FilterEditorEvent.createFilter(
          editor.state.fields.firstWhere(
            (field) => field.id == dateFormulaField.id,
          ),
        ),
      );
      await gridResponseFuture();

      final numberFilter = editor.state.filters
          .where((filter) => filter.fieldId == numberFormulaFieldId)
          .single as NumberFilter;
      expect(numberFilter.fieldType, FieldType.Number);
      editor.add(
        FilterEditorEvent.updateFilter(
          numberFilter.copyWith(
            condition: NumberFilterConditionPB.GreaterThanOrEqualTo,
            content: '10',
          ),
        ),
      );
      await gridResponseFuture();

      final dateFilter = editor.state.filters
          .where((filter) => filter.fieldId == dateFormulaField.id)
          .single as DateTimeFilter;
      expect(dateFilter.supportsRangeEndpoints, isTrue);
      editor.add(
        FilterEditorEvent.updateFilter(
          DateTimeFilter(
            filterId: dateFilter.filterId,
            fieldId: dateFilter.fieldId,
            fieldType: dateFilter.fieldType,
            condition: DateFilterConditionPB.DateEndsBetween,
            start: DateTime(2026, 12),
            end: DateTime(2026, 12, 31),
          ),
        ),
      );
      await gridResponseFuture();

      final editorSort = sortBloc = SortEditorBloc(
        viewId: context.viewId,
        fieldController: controller.fieldController,
        databaseController: controller,
      );
      editorSort.add(
        SortEditorEvent.createSort(
          fieldId: numberFormulaFieldId,
          condition: SortConditionPB.Descending,
        ),
      );
      await gridResponseFuture();
      expect(controller.fieldController.computedSorts, hasLength(1));
      expect(
        controller.fieldController.computedSorts.single.fieldId,
        numberFormulaFieldId,
      );
      expect(
        controller.fieldController.computedSorts.single.condition,
        SortConditionPB.Descending,
      );

      await editorSort.close();
      sortBloc = null;
      await editor.close();
      filterBloc = null;
      await controller.dispose();

      final reopenedView =
          await ViewBackendService.getView(context.viewId).then(
        (result) => result.fold(
          (view) => view,
          (error) => throw StateError(error.msg),
        ),
      );
      activeController = DatabaseController(view: reopenedView);
      final reopenedController = activeController;
      final reopenedResult = await reopenedController.open();
      reopenedResult.fold(
        (_) {},
        (error) => throw StateError(error.msg),
      );

      final filters = reopenedController.fieldController.computedFilters;
      final persistedNumber = filters
          .where((filter) => filter.fieldId == numberFormulaFieldId)
          .single as NumberFilter;
      final persistedDate = filters
          .where((filter) => filter.fieldId == dateFormulaField.id)
          .single as DateTimeFilter;
      expect(
        persistedNumber.condition,
        NumberFilterConditionPB.GreaterThanOrEqualTo,
      );
      expect(persistedNumber.content, '10');
      expect(persistedDate.condition, DateFilterConditionPB.DateEndsBetween);
      expect(persistedDate.start, DateTime(2026, 12));
      expect(persistedDate.end, DateTime(2026, 12, 31));
      expect(reopenedController.fieldController.computedSorts, hasLength(1));
      expect(
        reopenedController.fieldController.computedSorts.single.fieldId,
        numberFormulaFieldId,
      );
      expect(
        reopenedController.fieldController.computedSorts.single.condition,
        SortConditionPB.Descending,
      );
    } finally {
      await sortBloc?.close();
      await filterBloc?.close();
      await activeController.dispose();
      if (!originalControllerDisposed) {
        await context.databaseController.dispose();
      }
    }
  });
}
