import 'dart:async';

import 'package:appflowy/plugins/database/application/formula/formula_dependency_plan.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/related_data_watch.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/notification.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/notification.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-notification/subject.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart' show UserNotification;
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('physical rollup values are revalidated by typed value and position', () {
    final start = DateTime.utc(2026, 1, 1);
    final end = DateTime.utc(2026, 1, 2);
    final before = <Object?>[
      1, null, ['a', 'b'], FormulaDateRangeValue(start: start, end: end),
    ];
    expect(
      () => RollupFieldService.requireSameRelatedValues(before, [
        1.0, null, ['a', 'b'], FormulaDateRangeValue(start: start, end: end),
      ]),
      returnsNormally,
    );
    for (final changed in <List<Object?>>[
      [1, null, ['a', 'b']],
      [1, null, ['b', 'a'], FormulaDateRangeValue(start: start, end: end)],
      [1, null, ['a', 'b'], FormulaDateRangeValue(start: start)],
      [null, 1, ['a', 'b'], FormulaDateRangeValue(start: start, end: end)],
    ]) {
      expect(
        () => RollupFieldService.requireSameRelatedValues(before, changed),
        throwsFormatException,
      );
    }
  });

  group('Relation payload integrity', () {
    test('a typed empty relation is valid, null is not', () {
      expect(RollupFieldService.parseCellValue(FieldType.Relation, []), isEmpty);
      expect(RollupFieldService.relationIds(<String>[]), isEmpty);
      expect(() => RollupFieldService.relationIds(null), throwsFormatException);
    });

    test('rejects mixed lists, maps, scalars and blank ids', () {
      for (final value in <Object?>[
        'a',
        {'a': 1},
        {'a'},
        ['a', 1],
        ['a', null],
        ['a', ''],
        ['a', ' b'],
      ]) {
        expect(() => RollupFieldService.relationIds(value), throwsFormatException);
      }
    });

    test('protobuf repeated strings preserve order and remove duplicates', () {
      final data = RelationCellDataPB()..rowIds.addAll(['b', 'a', 'b']);
      expect(
        RollupFieldService.parseCellValue(FieldType.Relation, data.writeToBuffer()),
        ['b', 'a'],
      );
    });

    test('rejects wrong payload identity or type before parsing', () {
      final field = FieldPB(id: 'rel', fieldType: FieldType.Relation);
      final cell = CellPB(fieldId: 'rel', rowId: 'row', fieldType: FieldType.Relation);
      expect(RollupFieldService.checkedCellValue(cell, field, 'row'), isEmpty);
      expect(() => RollupFieldService.checkedCellValue(cell, field, 'other'),
          throwsFormatException,);
      cell.fieldType = FieldType.RichText;
      expect(() => RollupFieldService.checkedCellValue(cell, field, 'row'),
          throwsFormatException,);
    });

    test('rejects blank ids in protobuf rather than counting a page', () {
      final data = RelationCellDataPB()..rowIds.addAll(['a', '']);
      expect(() => RollupFieldService.parseCellValue(FieldType.Relation, data.writeToBuffer()),
          throwsFormatException,);
    });
  });

  group('Rollup schema compatibility', () {
    test('numeric rollup rejects changed text target', () {
      expect(() => RollupFieldService.validateAggregation(
          RollupAggregation.sum, FieldType.RichText,), throwsFormatException,);
      RollupFieldService.validateAggregation(RollupAggregation.sum, FieldType.Number);
    });

    test('date rollup rejects changed numeric target', () {
      expect(() => RollupFieldService.validateAggregation(
          RollupAggregation.latestDate, FieldType.Number,), throwsFormatException,);
      for (final type in [FieldType.DateTime, FieldType.CreatedTime, FieldType.LastEditedTime]) {
        RollupFieldService.validateAggregation(RollupAggregation.latestDate, type);
      }
    });

    test('count remains valid for different physical target types', () {
      RollupFieldService.validateAggregation(RollupAggregation.countValues, FieldType.RichText);
      RollupFieldService.validateAggregation(RollupAggregation.countValues, FieldType.Number);
    });
  });

  group('Formula related snapshot completeness', () {
    final plan = FormulaDependencyPlan.build(
      rootId: 'root',
      expression: 'prop("rel").length()',
      formulaForField: (_) => null,
      rollupForField: (_) => null,
      fieldType: (id) => id == 'rel' ? FieldType.Relation : null,
    );
    const page = FormulaPageReference(id: 'a', properties: {});

    test('missing related page cannot be counted as empty', () {
      expect(() => plan.evaluate(
        rowId: 'r',
        values: {'rel': ['a', 'b']},
        relatedPages: {'rel': [page]},
      ), throwsFormatException,);
    });

    test('invalid relation does not become an empty list', () {
      expect(() => plan.evaluate(
        rowId: 'r',
        values: {'rel': ['a', 1]},
        relatedPages: {'rel': [page]},
      ), throwsFormatException,);
    });

    test('related page order follows source and does not count duplicates', () {
      expect(plan.evaluate(
        rowId: 'r',
        values: {'rel': ['a', 'a']},
        relatedPages: {'rel': [page]},
      ), 1,);
    });
  });

  test('disposed notification generation ignores late invalidations', () {
    var changes = 0;
    final old = RelatedDataWatch(() => changes++);
    old.invalidate();
    expect(old.wasInvalidated, isTrue);
    old.dispose();
    final current = RelatedDataWatch(() => changes++);
    old.invalidate();
    expect(current.wasInvalidated, isFalse);
    expect(changes, 1);
    current.invalidate();
    expect(changes, 2);
    current.dispose();
  });

  test('untyped empty payload requires an explicitly verified row path', () {
    final field = FieldPB(id: 'rel', fieldType: FieldType.Relation);
    final empty = CellPB(fieldId: 'rel', rowId: 'row');
    expect(() => RollupFieldService.checkedCellValue(empty, field, 'row'),
        throwsFormatException,);
    expect(RollupFieldService.checkedCellValue(
      empty, field, 'row', allowUntypedEmpty: true,
    ), isEmpty,);
  });

  test('deleted or mismatched related row metadata is rejected', () {
    expect(() => RollupFieldService.validateRelatedRow('r', null),
        throwsFormatException,);
    expect(() => RollupFieldService.validateRelatedRow('r', RowMetaPB(id: 'other')),
        throwsFormatException,);
    RollupFieldService.validateRelatedRow('r', RowMetaPB(id: 'r'));
  });

  test('deleted target property is not converted into an empty formula value', () {
    final plan = FormulaDependencyPlan.build(
      rootId: 'root',
      expression: 'prop("rel").first().prop("price")',
      formulaForField: (_) => null,
      rollupForField: (_) => null,
      fieldType: (id) => id == 'rel' ? FieldType.Relation : null,
    );
    expect(() => plan.evaluate(
      rowId: 'r',
      values: {'rel': ['a']},
      relatedPages: {'rel': [const FormulaPageReference(id: 'a', properties: {})]},
    ), throwsFormatException,);
    expect(plan.evaluate(
      rowId: 'r',
      values: {'rel': ['a']},
      relatedPages: {
        'rel': [const FormulaPageReference(id: 'a', properties: {'price': null})],
      },
    ), isNull,);
  });

  test('a late read cannot publish after rapid relation invalidation', () async {
    final first = Completer<String>();
    final second = Completer<String>();
    final published = <String>[];
    final old = RelatedDataWatch(() {});
    Future<void> publish(Completer<String> read, RelatedDataWatch watch) async {
      final value = await read.future;
      if (watch.canPublish) published.add(value);
    }
    final pendingFirst = publish(first, old);
    old.invalidate();
    final current = RelatedDataWatch(() {});
    final pendingSecond = publish(second, current);
    second.complete('new');
    await pendingSecond;
    first.complete('old');
    await pendingFirst;
    expect(published, ['new']);
    old.dispose();
    current.dispose();
  });

  group('shared computed notification routing', () {
    late StreamController<SubscribeObject> stream;
    late RelatedNotificationHub hub;
    late int subscriptions;

    setUp(() {
      stream = StreamController<SubscribeObject>.broadcast(sync: true);
      subscriptions = 0;
      hub = RelatedNotificationHub(listen: (callback) {
        subscriptions++;
        return stream.stream.listen(callback);
      },);
    });

    tearDown(() async {
      await stream.close();
    });

    void send(String source, int type, String id) {
      stream.add(SubscribeObject(source: source, ty: type, id: id));
    }

    test('many overlapping readers share one stream and one key index', () {
      var notifications = 0;
      final readers = List.generate(
        1000,
        (_) => RelatedDataWatch(() => notifications++, hub: hub),
      );
      for (final reader in readers) {
        reader.watchView('target');
        reader.watchFieldsAndCells(['price'], ['row']);
      }
      expect(subscriptions, 1);
      expect(hub.activeWatchCount, 1000);
      expect(hub.activeKeyCount, 4);
      send('Database', DatabaseNotification.DidUpdateCell.value, 'other:price');
      expect(notifications, 0);
      send('Database', DatabaseNotification.DidUpdateCell.value, 'row:price');
      expect(notifications, 1000);
      expect(hub.activeWatchCount, 0);
      expect(hub.activeKeyCount, 0);
      for (final reader in readers) {
        expect(reader.canPublish, isFalse);
        reader.dispose();
      }
    });

    test('unrelated cell edits do not affect a different reader', () {
      var first = 0;
      var second = 0;
      final a = RelatedDataWatch(() => first++, hub: hub);
      final b = RelatedDataWatch(() => second++, hub: hub);
      a.watchFieldsAndCells(['p'], ['a']);
      b.watchFieldsAndCells(['p'], ['b']);
      send('Database', DatabaseNotification.DidUpdateCell.value, 'a:p');
      expect(first, 1);
      expect(second, 0);
      expect(b.canPublish, isTrue);
      a.dispose();
      b.dispose();
      expect(hub.activeKeyCount, 0);
    });

    test('sharing and workspace events invalidate all active generations', () {
      for (final event in [
        ('Workspace', FolderNotification.DidUpdateSharedUsers.value),
        ('Workspace', FolderNotification.DidUpdateSharedViews.value),
        ('User', UserNotification.DidOpenWorkspace.value),
        ('User', UserNotification.UserAuthStateChanged.value),
      ]) {
        var changed = 0;
        final a = RelatedDataWatch(() => changed++, hub: hub);
        final b = RelatedDataWatch(() => changed++, hub: hub);
        a.watchView('one');
        b.watchView('two');
        send(event.$1, event.$2, 'not-a-view-id');
        expect(changed, 2);
        expect(a.canPublish, isFalse);
        expect(b.canPublish, isFalse);
        a.dispose();
        b.dispose();
      }
    });

    test('row fetch and view deletion invalidate readers of the affected object', () {
      var changed = 0;
      final a = RelatedDataWatch(() => changed++, hub: hub);
      a.watchFieldsAndCells(['price'], ['row']);
      send('Database', DatabaseNotification.DidFetchRow.value, 'row');
      expect(changed, 1);
      final b = RelatedDataWatch(() => changed++, hub: hub);
      b.watchView('target');
      send('Workspace', FolderNotification.DidDeleteView.value, 'target');
      expect(changed, 2);
      a.dispose();
      b.dispose();
    });

    test('disposal removes only its keys and cancels last subscription', () {
      final a = RelatedDataWatch(() {}, hub: hub);
      final b = RelatedDataWatch(() {}, hub: hub);
      a.watchView('target');
      b.watchView('target');
      a.dispose();
      expect(hub.activeWatchCount, 1);
      expect(hub.activeKeyCount, 1);
      expect(stream.hasListener, isTrue);
      b.dispose();
      expect(hub.activeKeyCount, 0);
      expect(stream.hasListener, isFalse);
    });

    test('silent closed-target fallback invalidates once and releases keys', () async {
      var changes = 0;
      final watch = RelatedDataWatch(
        () => changes++,
        hub: hub,
        revalidationInterval: Duration.zero,
      );
      watch.watchView('target');
      watch.armRevalidation();
      watch.armRevalidation();
      await Future<void>.delayed(Duration.zero);
      expect(changes, 1);
      expect(watch.canPublish, isFalse);
      expect(hub.activeWatchCount, 0);
      watch.dispose();
    });

    test('disposed generation cannot fire scheduled fallback', () async {
      var changes = 0;
      final watch = RelatedDataWatch(
        () => changes++,
        hub: hub,
        revalidationInterval: Duration.zero,
      );
      watch.watchView('target');
      watch.armRevalidation();
      watch.dispose();
      await Future<void>.delayed(Duration.zero);
      expect(changes, 0);
      expect(hub.activeWatchCount, 0);
    });
  });
}
