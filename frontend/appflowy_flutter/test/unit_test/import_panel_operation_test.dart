import 'dart:async';

import 'package:appflowy/workspace/presentation/home/menu/sidebar/import/import_panel_operation.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('closing before the file picker resolves prevents a Rust import', () async {
    final operation = ImportPanelOperation();
    final task = operation.start()!;
    final picker = Completer<String>();
    final reading = operation.whileActive(task, () => picker.future);
    var rustCalls = 0;

    operation.cancel();
    picker.complete('project.csv');
    expect(await reading, isNull);
    expect(await operation.whileActive(task, () async => ++rustCalls), isNull);
    expect(rustCalls, 0);
  });

  test('a cancelled Rust completion cannot publish or finish a newer operation', () async {
    final operation = ImportPanelOperation();
    final old = operation.start()!;
    expect(operation.start(), isNull);
    final rust = Completer<String>();
    final worked = operation.whileActive(old, () => rust.future);

    operation.cancel();
    final next = operation.start()!;
    rust.complete('old-table');
    expect(await worked, isNull);
    expect(operation.finish(old), isFalse);
    expect(operation.isCurrent(next), isTrue);
    expect(await operation.whileActive(next, () async => 'new-table'), 'new-table');
    expect(operation.finish(next), isTrue);
  });
}
