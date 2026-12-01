import 'dart:async';

import 'package:appflowy/plugins/database/application/request_generation.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('RequestGeneration', () {
    late RequestGeneration requests;
    late List<String> applied;
    late List<Object> errors;

    setUp(() {
      requests = RequestGeneration();
      applied = [];
      errors = [];
    });

    tearDown(() => requests.dispose());

    test('ignores a late initial summary after refresh succeeds', () async {
      final initial = Completer<String>();
      final refresh = Completer<String>();

      final initialRequest = requests.run(
        load: () => initial.future,
        isActive: () => true,
        onValue: applied.add,
        onError: errors.add,
      );
      final refreshRequest = requests.run(
        load: () => refresh.future,
        isActive: () => true,
        onValue: applied.add,
        onError: errors.add,
      );

      refresh.complete('revision-2');
      await refreshRequest;
      initial.complete('revision-1');
      await initialRequest;

      expect(applied, ['revision-2']);
      expect(errors, isEmpty);
    });

    test('ignores a late returned summary error after refresh succeeds', () async {
      final initial = Completer<(String?, Object?)>();
      final refresh = Completer<(String?, Object?)>();

      void applyResult((String?, Object?) result) {
        final (summary, error) = result;
        if (error != null) {
          errors.add(error);
        } else {
          applied.add(summary!);
        }
      }

      final initialRequest = requests.run(
        load: () => initial.future,
        isActive: () => true,
        onValue: applyResult,
        onError: errors.add,
      );
      final refreshRequest = requests.run(
        load: () => refresh.future,
        isActive: () => true,
        onValue: applyResult,
        onError: errors.add,
      );

      refresh.complete(('revision-2', null));
      await refreshRequest;
      initial.complete((null, StateError('stale summary failure')));
      await initialRequest;

      expect(applied, ['revision-2']);
      expect(errors, isEmpty);
    });

    test('ignores a late thrown error after refresh succeeds', () async {
      final initial = Completer<String>();
      final refresh = Completer<String>();

      final initialRequest = requests.run(
        load: () => initial.future,
        isActive: () => true,
        onValue: applied.add,
        onError: errors.add,
      );
      final refreshRequest = requests.run(
        load: () => refresh.future,
        isActive: () => true,
        onValue: applied.add,
        onError: errors.add,
      );

      refresh.complete('revision-2');
      await refreshRequest;
      initial.completeError(StateError('stale request failed'));
      await initialRequest;

      expect(applied, ['revision-2']);
      expect(errors, isEmpty);
    });

    test('delivers an error from the current generation', () async {
      final request = requests.run<String>(
        load: () async => throw StateError('current request failed'),
        isActive: () => true,
        onValue: applied.add,
        onError: errors.add,
      );

      await request;

      expect(applied, isEmpty);
      expect(errors, hasLength(1));
      expect(errors.single, isA<StateError>());
    });
  });
}
