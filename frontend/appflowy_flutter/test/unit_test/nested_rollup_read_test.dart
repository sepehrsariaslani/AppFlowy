import 'dart:convert';

import 'package:appflowy/plugins/database/application/formula/computed_field_migration_plan.dart';
import 'package:appflowy/plugins/database/application/formula/nested_rollup_read.dart';
import 'package:appflowy/plugins/database/application/formula/related_computed_schema.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:collection/collection.dart';
import 'package:flutter_test/flutter_test.dart';

FieldPB field(String id, FieldType type, {String? target}) => FieldPB(
      id: id,
      name: id,
      fieldType: type,
      typeOptionData: target == null
          ? const []
          : RelationTypeOptionPB(databaseId: target).writeToBuffer(),
    );

RollupDefinition rollup(String relation, String target, RollupAggregation operation) =>
    RollupDefinition(
      relationFieldId: relation,
      targetFieldId: target,
      aggregation: operation,
    );

RollupDatabaseSchema database(
  String id,
  List<FieldPB> fields, {
  Map<String, RollupDefinition> rollups = const {},
  Map<String, String> formulas = const {},
}) {
  final viewId = 'view-$id';
  return RollupDatabaseSchema(
    metadata: RelatedComputedSchema.fromViews(
      databaseId: id,
      anchorViewId: viewId,
      registeredViewIds: [viewId],
      views: [
        ComputedFieldViewSnapshot(
          viewId: viewId,
          extraJson: jsonEncode({
            'databaseFormulaFields': formulas,
            'databaseRollupFields': rollups.map((id, value) => MapEntry(id, value.toJson())),
          }),
        ),
      ],
    ),
    fields: fields,
  );
}

void main() {
  late Map<String, RollupDatabaseSchema> schemas;
  late Map<(String, String, String), Object?> cells;
  late List<(String, String, List<String>)> calls;
  late bool current;

  NestedRollupRead session({int maxDepth = 12, int maxCells = 4096}) =>
      NestedRollupRead(
        loadDatabase: (id) async => schemas[id]!,
        readCells: (db, field, ids) async {
          calls.add((db.databaseId, field.id, ids));
          return [
            for (final id in ids) cells[(db.databaseId, field.id, id)],
          ];
        },
        aggregate: (operation, values) => RollupFieldService.aggregate(
          aggregation: operation,
          values: values,
          totalRelatedRows: values.length,
          typed: true,
        ),
        sameValue: const DeepCollectionEquality().equals,
        canPublish: () => current,
        maxDepth: maxDepth,
        maxCells: maxCells,
      );

  setUp(() {
    schemas = {
      'orders': database('orders', [
        field('lines', FieldType.Relation, target: 'lines'),
        field('total', FieldType.RichText),
      ], rollups: {
        'total': rollup('lines', 'subtotal', RollupAggregation.sum),
      },),
      'lines': database('lines', [
        field('items', FieldType.Relation, target: 'items'),
        field('subtotal', FieldType.RichText),
      ], rollups: {
        'subtotal': rollup('items', 'price', RollupAggregation.sum),
      },),
      'items': database('items', [field('price', FieldType.Number)]),
    };
    cells = {
      ('orders', 'lines', 'o1'): ['l1', 'l2', 'l1'],
      ('orders', 'lines', 'o2'): ['l2'],
      ('orders', 'lines', 'empty'): <String>[],
      ('lines', 'items', 'l1'): ['i1', 'i2'],
      ('lines', 'items', 'l2'): ['i2'],
      ('items', 'price', 'i1'): 10,
      ('items', 'price', 'i2'): 5,
    };
    calls = [];
    current = true;
  });

  test('nested sums are batched by unique child row and preserve parent totals', () async {
    final read = session();
    final plan = await read.plan('orders', 'total');
    expect(plan.scalarType, FieldType.Number);
    expect(await read.evaluate(plan, ['o1', 'o2', 'empty']), [20, 5, null]);
    expect(calls.map((call) => call.$1), ['orders', 'lines', 'items']);
    expect(calls[2].$3, ['i1', 'i2']);
    await read.verify();
    expect(calls.length, 6);
  });

  test('cycles are rejected on schema alone even without rows', () async {
    schemas['items'] = database('items', [
      field('orders', FieldType.Relation, target: 'orders'),
      field('price', FieldType.RichText),
    ], rollups: {'price': rollup('orders', 'total', RollupAggregation.sum)},);
    await expectLater(session().plan('orders', 'total'), throwsFormatException);
    expect(calls, isEmpty);
  });

  test('draft root cannot be reached through an existing target chain', () async {
    await expectLater(session().plan('lines', 'subtotal', forbidden: ('items', 'price')),
        throwsFormatException,);
  });

  test('schema path depth is bounded and fails before reading rows', () async {
    await expectLater(session(maxDepth: 1).plan('orders', 'total'), throwsFormatException);
    expect(calls, isEmpty);
  });

  test('computed formula backing and incompatible nested result fail closed', () async {
    schemas['items'] = database('items', [field('price', FieldType.RichText)],
        formulas: {'price': '1'},);
    await expectLater(session().plan('orders', 'total'), throwsFormatException);
    schemas['items'] = database('items', [field('price', FieldType.RichText)]);
    await expectLater(session().plan('orders', 'total'), throwsFormatException);
  });

  test('same property identifiers in different databases do not form a cycle', () async {
    schemas['orders'] = database('orders', [
      field('lines', FieldType.Relation, target: 'lines'),
      field('subtotal', FieldType.RichText),
    ], rollups: {'subtotal': rollup('lines', 'subtotal', RollupAggregation.sum)},);
    expect((await session().plan('orders', 'subtotal')).scalarType, FieldType.Number);
  });

  test('cell budget rejects fan-out before reading excess cells', () async {
    final read = session(maxCells: 2);
    final plan = await read.plan('orders', 'total');
    await expectLater(read.evaluate(plan, ['o1']), throwsFormatException);
    expect(calls.length, 1);
  });

  test('a changed physical value rejects the entire result on verify', () async {
    final read = session();
    final plan = await read.plan('orders', 'total');
    await read.evaluate(plan, ['o1']);
    cells[('items', 'price', 'i2')] = 7;
    await expectLater(read.verify(), throwsFormatException);
  });

  test('a changed relation rejects the entire result on verify', () async {
    final read = session();
    final plan = await read.plan('orders', 'total');
    await read.evaluate(plan, ['o1']);
    cells[('orders', 'lines', 'o1')] = ['l1'];
    await expectLater(read.verify(), throwsFormatException);
  });

  test('revocation during a cell read prevents publishing a nested result', () async {
    final read = NestedRollupRead(
      loadDatabase: (id) async => schemas[id]!,
      readCells: (db, property, ids) async {
        if (db.databaseId == 'items') current = false;
        return [for (final id in ids) cells[(db.databaseId, property.id, id)]];
      },
      aggregate: (operation, values) => RollupFieldService.aggregate(
        aggregation: operation,
        values: values,
        totalRelatedRows: values.length,
        typed: true,
      ),
      sameValue: const DeepCollectionEquality().equals,
      canPublish: () => current,
    );
    final plan = await read.plan('orders', 'total');
    await expectLater(read.evaluate(plan, ['o1']), throwsFormatException);
  });

  test('revocation during verification rejects the computed result', () async {
    var verifying = false;
    final read = NestedRollupRead(
      loadDatabase: (id) async => schemas[id]!,
      readCells: (db, property, ids) async {
        if (verifying) current = false;
        return [for (final id in ids) cells[(db.databaseId, property.id, id)]];
      },
      aggregate: (operation, values) => RollupFieldService.aggregate(
        aggregation: operation,
        values: values,
        totalRelatedRows: values.length,
        typed: true,
      ),
      sameValue: const DeepCollectionEquality().equals,
      canPublish: () => current,
    );
    final plan = await read.plan('orders', 'total');
    await read.evaluate(plan, ['o1']);
    verifying = true;
    await expectLater(read.verify(), throwsFormatException);
  });

  test('definition change is caught before re-reading cell values', () async {
    final read = session();
    final plan = await read.plan('orders', 'total');
    await read.evaluate(plan, ['o1']);
    schemas['lines'] = database('lines', schemas['lines']!.fields.values.toList(),
        rollups: {'subtotal': rollup('items', 'price', RollupAggregation.average)},);
    await expectLater(read.verify(), throwsFormatException);
    expect(calls.length, 3);
  });

  test('invalidation and sealing prevent reuse of a stale read generation', () async {
    final read = session();
    final plan = await read.plan('orders', 'total');
    await read.evaluate(plan, ['o1']);
    current = false;
    await expectLater(read.verify(), throwsFormatException);
    current = true;
    final second = session();
    final secondPlan = await second.plan('orders', 'total');
    await second.evaluate(secondPlan, ['o1']);
    await second.verify();
    await expectLater(second.evaluate(secondPlan, ['o1']), throwsFormatException);
  });

  test('unknown or non-list relation payload is not treated as empty', () async {
    final read = session();
    final plan = await read.plan('orders', 'total');
    cells[('orders', 'lines', 'o1')] = null;
    await expectLater(read.evaluate(plan, ['o1']), throwsFormatException);
  });

  test('malformed relation type option rejects planning', () async {
    schemas['lines'] = database('lines', [
      FieldPB(id: 'items', fieldType: FieldType.Relation, typeOptionData: [255]),
      field('subtotal', FieldType.RichText),
    ], rollups: {'subtotal': rollup('items', 'price', RollupAggregation.sum)},);
    await expectLater(session().plan('orders', 'total'), throwsFormatException);
  });

  test('short cell response rejects the read without aggregating', () async {
    final read = NestedRollupRead(
      loadDatabase: (id) async => schemas[id]!,
      readCells: (_, __, ___) async => [],
      aggregate: (_, __) => throw StateError('must not aggregate incomplete data'),
      sameValue: const DeepCollectionEquality().equals,
    );
    final plan = await read.plan('orders', 'total');
    await expectLater(read.evaluate(plan, ['o1']), throwsFormatException);
  });

  test('logical scalar and list results control the outer aggregation', () {
    expect(NestedRollupPlan.scalarTypeFor(RollupAggregation.percentEmpty), FieldType.Number);
    expect(NestedRollupPlan.scalarTypeFor(RollupAggregation.dateRange), FieldType.DateTime);
    expect(NestedRollupPlan.scalarTypeFor(RollupAggregation.showOriginal), isNull);
    expect(() => NestedRollupPlan.validateAggregation(RollupAggregation.sum, null),
        throwsFormatException,);
    expect(() => NestedRollupPlan.validateAggregation(
      RollupAggregation.latestDate, FieldType.Number,
    ), throwsFormatException,);
    NestedRollupPlan.validateAggregation(RollupAggregation.countValues, null);
  });
}
