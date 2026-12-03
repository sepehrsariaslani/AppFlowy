import 'dart:async';

import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/filter_entities.dart';
import 'package:appflowy/plugins/database/application/field/sort_entities.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-error/code.pbenum.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:flutter_test/flutter_test.dart';

import 'util.dart';

void main() {
  late AppFlowyGridTest gridTest;

  setUpAll(() async {
    gridTest = await AppFlowyGridTest.ensureInitialized();
  });

  test('locked view rejects computed query changes without altering metadata',
      () async {
    final context = await gridTest.makeDefaultTestGrid();
    var controller = context.databaseController;
    try {
      final formula = (await FieldBackendService.createField(
        viewId: context.viewId,
        fieldName: 'Computed value',
      ))
          .getOrThrow();
      (await RowBackendService.createRow(viewId: context.viewId)).getOrThrow();
      (await ViewBackendService.updateViewExtra(
        viewId: context.viewId,
        update: (extra) => ComputedFieldMetadata.read(extra).writeFormula(
          extra,
          fieldId: formula.id,
          expression: '1 + 1',
        ),
      ))
          .getOrThrow();
      await controller.dispose();
      final view =
          (await ViewBackendService.getView(context.viewId)).getOrThrow();
      controller = DatabaseController(view: view);
      (await controller.open()).getOrThrow();
      final filter = NumberFilter(
        filterId: 'number-filter',
        fieldId: formula.id,
        fieldType: FieldType.Number,
        condition: NumberFilterConditionPB.Equal,
        content: '2',
      );
      (await controller.saveComputedFilter(filter)).getOrThrow();
      (await controller.setComputedGroupByField(formula.id)).getOrThrow();
      for (var i = 0; i < 80 && controller.computedGroups.isEmpty; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 100));
      }
      expect(controller.computedGroups, hasLength(1));
      final groupId = controller.computedGroups.single.id;
      final before =
          (await ViewBackendService.getView(context.viewId)).getOrThrow().extra;
      (await ViewBackendService.lockView(context.viewId)).getOrThrow();

      final deniedFilter =
          await controller.saveComputedFilter(filter.copyWith(content: '3'));
      final deniedSort = await controller.saveComputedSort(
        DatabaseSort(
          sortId: 'sort',
          fieldId: formula.id,
          condition: SortConditionPB.Ascending,
        ),
      );
      final deniedGroup = await controller.setComputedGroupByField(null);
      for (final result in [deniedFilter, deniedSort, deniedGroup]) {
        expect(result.isFailure, isTrue);
        expect(result.getFailure().code, ErrorCode.UserUnauthorized);
      }
      final groupAvailable =
          controller.computedGroups.any((g) => g.id == groupId);
      final deniedCollapse =
          await controller.setComputedGroupCollapsed(groupId, collapsed: true);
      if (groupAvailable) {
        expect(deniedCollapse.isFailure, isTrue);
        expect(deniedCollapse.getFailure().code, ErrorCode.UserUnauthorized);
      }
      expect(controller.isComputedGroupCollapsed(groupId), isFalse);
      expect(
        (await ViewBackendService.getView(context.viewId)).getOrThrow().extra,
        before,
      );

      (await ViewBackendService.unlockView(context.viewId)).getOrThrow();
      (await controller.saveComputedFilter(filter.copyWith(content: '3')))
          .getOrThrow();
      expect(
        (controller.fieldController.computedFilters.single as NumberFilter)
            .content,
        '3',
      );
    } finally {
      await controller.dispose();
    }
  });

  test('queued metadata update checks authorization after the preceding write',
      () async {
    final context = await gridTest.makeDefaultTestGrid();
    try {
      final gate = Completer<void>();
      var allowed = true;
      var guardCalled = false;
      var deniedMutationCalled = false;
      final first = ViewBackendService.updateViewExtra(
        viewId: context.viewId,
        authorize: () async {
          await gate.future;
          return null;
        },
        update: (extra) => extra['first'] = true,
      );
      final second = ViewBackendService.updateViewExtra(
        viewId: context.viewId,
        authorize: () async {
          guardCalled = true;
          return allowed ? null : FlowyError(code: ErrorCode.UserUnauthorized);
        },
        update: (extra) => deniedMutationCalled = true,
      );
      await Future<void>.delayed(Duration.zero);
      expect(guardCalled, isFalse);
      allowed = false;
      gate.complete();
      (await first).getOrThrow();
      expect((await second).isFailure, isTrue);
      expect(guardCalled, isTrue);
      expect(deniedMutationCalled, isFalse);
    } finally {
      await context.databaseController.dispose();
    }
  });

  test('authorization guard and stale conditional updates do not overwrite',
      () async {
    final context = await gridTest.makeDefaultTestGrid();
    try {
      final initial =
          (await ViewBackendService.getView(context.viewId)).getOrThrow().extra;
      var updateCalled = false;
      final denied = await ViewBackendService.updateViewExtra(
        viewId: context.viewId,
        authorize: () async => FlowyError(code: ErrorCode.UserUnauthorized),
        update: (extra) {
          updateCalled = true;
          extra['mustNotAppear'] = true;
        },
      );
      expect(denied.isFailure, isTrue);
      expect(updateCalled, isFalse);
      expect(
        (await ViewBackendService.getView(context.viewId)).getOrThrow().extra,
        initial,
      );

      final results = await Future.wait([
        ViewBackendService.updateView(
          viewId: context.viewId,
          expectedExtra: initial,
          extra: '{"writer":"first"}',
        ),
        ViewBackendService.updateView(
          viewId: context.viewId,
          expectedExtra: initial,
          extra: '{"writer":"second"}',
        ),
      ]);
      expect(results.where((result) => result.isSuccess), hasLength(1));
      final failure =
          results.singleWhere((result) => result.isFailure).getFailure();
      expect(failure.code, ErrorCode.Conflict);
      final persisted =
          (await ViewBackendService.getView(context.viewId)).getOrThrow().extra;
      expect(persisted, anyOf('{"writer":"first"}', '{"writer":"second"}'));
    } finally {
      await context.databaseController.dispose();
    }
  });
}
