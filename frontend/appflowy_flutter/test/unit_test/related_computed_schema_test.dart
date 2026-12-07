import 'dart:async';
import 'dart:convert';

import 'package:appflowy/plugins/database/application/formula/computed_field_migration_plan.dart';
import 'package:appflowy/plugins/database/application/formula/related_computed_schema.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  DatabaseMetaPB entry(String view, {String database = 'db'}) =>
      DatabaseMetaPB(databaseId: database, viewId: view);

  List<String> ids(Iterable<DatabaseMetaPB> entries) =>
      RelatedComputedSchema.checkedViewIds(
        databaseId: 'db',
        anchorViewId: 'a',
        registrations: entries,
      );

  ComputedFieldViewSnapshot view(String id, Map<String, Object?> extra) =>
      ComputedFieldViewSnapshot(viewId: id, extraJson: jsonEncode(extra));

  Map<String, Object?> formula(String expression) => {
        'databaseFormulaFields': {'price': expression},
      };

  Map<String, Object?> rollup(String aggregation, {String? option}) => {
        'databaseComputedFieldsVersion': 1,
        'databaseRollupFields': {
          'total': {
            'relationFieldId': 'relation',
            'targetFieldId': 'amount',
            'aggregation': aggregation,
            if (option != null) 'futureOption': option,
          },
        },
      };

  RelatedComputedSchema snapshot(
    Iterable<ComputedFieldViewSnapshot> views, {
    List<String> registered = const ['a', 'b'],
  }) =>
      RelatedComputedSchema.fromViews(
        databaseId: 'db',
        anchorViewId: 'a',
        registeredViewIds: registered,
        views: views,
      );

  test('native registrations are stable, unique and database-scoped', () {
    expect(ids([entry('b'), entry('a')]), ['a', 'b']);
    for (final invalid in [
      <DatabaseMetaPB>[],
      [entry('b')],
      [entry('a'), entry('a')],
      [entry('a'), entry('')],
      [entry('a'), entry(' b')],
      [entry('a'), entry('b', database: 'other')],
      [entry('a'), ...List.generate(64, (i) => entry('v$i'))],
    ]) {
      expect(() => ids(invalid), throwsFormatException);
    }
  });

  test('computed backing in a different linked view is never physical text', () {
    final schema = snapshot([view('a', {}), view('b', formula('1'))]);
    expect(schema.computedFieldIds, {'price'});
    expect(schema.formulas, {'price': '1'});
    expect(schema.rollups, isEmpty);
    expect(() => schema.formulas['price'] = '2', throwsUnsupportedError);
    expect(schema.viewExtras.keys, unorderedEquals(['a', 'b']));
  });

  test('compatible definitions in multiple views are classified once', () {
    final schema = snapshot([view('a', formula('1')), view('b', formula('1'))]);
    expect(schema.computedFieldIds, {'price'});
  });

  test('missing, duplicate or unregistered view metadata is not accepted', () {
    for (final invalid in [
      [view('a', {})],
      [view('a', {}), view('a', {})],
      [view('a', {}), view('b', {}), view('other', {})],
    ]) {
      expect(() => snapshot(invalid), throwsFormatException);
    }
  });

  test('future metadata version or malformed definitions fail closed', () {
    for (final extra in <Map<String, Object?>>[
      {'databaseComputedFieldsVersion': 999},
      {'databaseRollupFields': 'invalid'},
      {'databaseFormulaFields': {'price': 3}},
    ]) {
      expect(() => snapshot([view('a', {}), view('b', extra)]),
          throwsFormatException,);
    }
  });

  test('conflicting formula text and formula versus rollup are rejected', () {
    expect(() => snapshot([view('a', formula('1')), view('b', formula('2'))]),
        throwsFormatException,);
    expect(() => snapshot([
      view('a', {'databaseFormulaFields': {'total': '1'}}),
      view('b', rollup('sum')),
    ]), throwsFormatException,);
  });

  test('conflicting rollup operations or unknown options are rejected', () {
    expect(() => snapshot([view('a', rollup('sum')), view('b', rollup('average'))]),
        throwsFormatException,);
    expect(() => snapshot([
      view('a', rollup('sum', option: 'left')),
      view('b', rollup('sum', option: 'right')),
    ]), throwsFormatException,);
  });

  test('revalidation compares metadata from every registered view', () {
    final before = snapshot([view('a', {}), view('b', formula('1'))]);
    expect(before.sameSnapshot(
      snapshot([view('b', formula('1')), view('a', {})], registered: ['b', 'a']),
    ), isTrue,);
    expect(before.sameSnapshot(
      snapshot([view('a', {}), view('b', formula('2'))]),
    ), isFalse,);
    expect(before.sameSnapshot(
      snapshot([view('a', {})], registered: ['a']),
    ), isFalse,);
    expect(before.sameSnapshot(
      snapshot([view('a', {}), view('b', formula('1')), view('c', {})],
          registered: ['a', 'b', 'c'],),
    ), isFalse,);
  });

  group('registered metadata read lifecycle', () {
    Future<RelatedComputedSchema> read({
      Future<List<DatabaseMetaPB>> Function()? registrations,
      Future<void> Function(String)? access,
      Future<ComputedFieldViewSnapshot> Function(String)? metadata,
      void Function(String)? watch,
      bool Function()? current,
    }) =>
        RelatedComputedSchema.read(
          databaseId: 'db',
          anchorViewId: 'a',
          readRegistrations: registrations ?? () async => [entry('a'), entry('b')],
          requireReadAccess: access ?? (_) async {},
          readView: metadata ?? (id) async => view(id, {}),
          watchView: watch,
          canPublish: current,
        );

    test('authorization and watchers precede all metadata reads', () async {
      final events = <String>[];
      final result = await read(
        registrations: () async {
          events.add('index');
          return [entry('b'), entry('a')];
        },
        access: (id) async { events.add('allow:$id'); },
        metadata: (id) async {
          events.add('read:$id');
          return view(id, id == 'b' ? formula('1') : {});
        },
        watch: (id) { events.add('watch:$id'); },
      );
      expect(result.computedFieldIds, {'price'});
      expect(events, [
        'allow:a', 'index', 'watch:a', 'watch:b',
        'allow:a', 'read:a', 'allow:b', 'read:b',
        'allow:a', 'index', 'allow:a', 'allow:b',
      ]);
    });

    test('denied access never reads the denied view metadata', () async {
      final reads = <String>[];
      await expectLater(read(
        access: (id) async {
          if (id == 'b') throw const FormatException('denied');
        },
        metadata: (id) async {
          reads.add(id);
          return view(id, {});
        },
      ), throwsFormatException,);
      expect(reads, ['a']);
    });

    test('access revoked after a metadata read rejects the whole result', () async {
      var readsOfB = 0;
      await expectLater(read(
        access: (id) async {
          if (id == 'b' && readsOfB > 0) {
            throw const FormatException('revoked');
          }
        },
        metadata: (id) async {
          if (id == 'b') readsOfB++;
          return view(id, {});
        },
      ), throwsFormatException,);
      expect(readsOfB, 1);
    });

    test('an added or deleted linked view invalidates the read', () async {
      for (final changed in [
        [entry('a')],
        [entry('a'), entry('b'), entry('c')],
      ]) {
        var requests = 0;
        await expectLater(read(
          registrations: () async =>
              requests++ == 0 ? [entry('a'), entry('b')] : changed,
        ), throwsFormatException,);
        expect(requests, 2);
      }
    });

    test('late metadata is discarded without reading another view', () async {
      final pending = Completer<ComputedFieldViewSnapshot>();
      final started = Completer<void>();
      final reads = <String>[];
      var current = true;
      final future = read(
        current: () => current,
        metadata: (id) {
          reads.add(id);
          if (!started.isCompleted) started.complete();
          return pending.future;
        },
      );
      final assertion = expectLater(future, throwsFormatException);
      await started.future;
      current = false;
      pending.complete(view('a', {}));
      await assertion;
      expect(reads, ['a']);
    });

    test('mismatched view identity cannot be used for metadata', () async {
      await expectLater(
        read(metadata: (_) async => view('other', {})),
        throwsFormatException,
      );
    });
  });

  group('database-scoped computed definition writes', () {
    test('a valid draft preserves unrelated view metadata', () {
      final original = {'layout': {'width': 300}, ...formula('1')};
      final before = snapshot([view('a', original), view('b', {})]);
      final current = Map<String, dynamic>.from(jsonDecode(jsonEncode(original)) as Map);
      before.applyViewUpdate(
        viewId: 'a',
        extra: current,
        update: (extra) => extra['databaseFormulaFields'] = {'price': '2'},
      );
      expect(current['layout'], {'width': 300});
      expect(current['databaseFormulaFields'], {'price': '2'});
      expect(before.formulas['price'], '1');
    });

    test('conflicting sibling definitions cannot be introduced by a save', () {
      final original = formula('1');
      final before = snapshot([view('a', original), view('b', original)]);
      final current = Map<String, dynamic>.from(original);
      expect(() => before.applyViewUpdate(
        viewId: 'a',
        extra: current,
        update: (extra) {
          (extra['databaseFormulaFields'] as Map)['price'] = '2';
        },
      ), throwsFormatException,);
      expect(current, formula('1'));
      expect(original, formula('1'));
    });

    test('a stale source view rejects even a nonconflicting draft', () {
      final before = snapshot([view('a', formula('1')), view('b', {})]);
      final current = <String, dynamic>{...formula('3')};
      var invoked = false;
      expect(() => before.applyViewUpdate(
        viewId: 'a', extra: current,
        update: (_) { invoked = true; },
      ), throwsFormatException,);
      expect(invoked, isFalse);
      expect(current, formula('3'));
    });

    test('unregistered destination and malformed draft leave input untouched', () {
      final before = snapshot([view('a', formula('1')), view('b', {})]);
      final current = <String, dynamic>{...formula('1')};
      expect(() => before.applyViewUpdate(
        viewId: 'missing', extra: current, update: (_) {},
      ), throwsFormatException,);
      expect(() => before.applyViewUpdate(
        viewId: 'a', extra: current,
        update: (extra) => extra['databaseComputedFieldsVersion'] = 999,
      ), throwsFormatException,);
      expect(current, formula('1'));
    });

    test('same database writes serialize while independent databases proceed', () async {
      final queue = ComputedDefinitionWriteQueue();
      final started = Completer<void>();
      final release = Completer<void>();
      final events = <String>[];
      final first = queue.run('db', () async {
        events.add('first');
        started.complete();
        await release.future;
        events.add('finished');
      });
      await started.future;
      final second = queue.run('db', () async { events.add('second'); });
      await queue.run('other', () async { events.add('other'); });
      expect(events, ['first', 'other']);
      release.complete();
      await Future.wait([first, second]);
      expect(events, ['first', 'other', 'finished', 'second']);
    });

    test('failed write releases the database queue for the next caller', () async {
      final queue = ComputedDefinitionWriteQueue();
      final first = queue.run<int>('db', () async => throw StateError('failed'));
      final failed = expectLater(first, throwsStateError);
      final next = queue.run('db', () async => 42);
      await failed;
      expect(await next, 42);
    });
  });
}
