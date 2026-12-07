import 'package:appflowy/plugins/database/grid/presentation/widgets/header/grid_column_resize_handle.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const grip = ValueKey('resize-grip');

  Widget fixture({
    required TextDirection direction,
    required ValueChanged<double> offset,
    required VoidCallback commit,
    required VoidCallback cancel,
    bool enabled = true,
    Object scope = 'column',
  }) =>
      Directionality(
        textDirection: direction,
        child: Center(
          child: GridColumnResizeHandle(
            enabled: enabled,
            scope: scope,
            onStart: () {},
            onOffset: offset,
            onCommit: commit,
            onCancel: cancel,
            child: const SizedBox(key: grip, width: 32, height: 32),
          ),
        ),
      );

  Future<TestGesture> begin(WidgetTester tester) async {
    final gesture = await tester.startGesture(tester.getCenter(find.byKey(grip)));
    await gesture.moveBy(const Offset(30, 0));
    await tester.pump();
    return gesture;
  }

  testWidgets('rightward drag expands LTR and shrinks RTL', (tester) async {
    for (final direction in TextDirection.values) {
      final offsets = <double>[];
      var commits = 0;
      await tester.pumpWidget(fixture(
        direction: direction,
        offset: offsets.add,
        commit: () => commits++,
        cancel: () {},
      ),);

      final gesture = await begin(tester);
      final initial = offsets.isEmpty ? 0.0 : offsets.last;
      await gesture.moveBy(const Offset(20, 0));
      await gesture.up();
      await tester.pump();

      expect(offsets.last - initial,
          direction == TextDirection.rtl ? -20 : 20,);
      expect(commits, 1);
    }
  });

  for (final reason in ['read only', 'field changed', 'Escape', 'pointer cancelled']) {
    testWidgets('does not persist after $reason', (tester) async {
      var commits = 0;
      var cancellations = 0;
      Widget build({bool enabled = true, Object scope = 'column'}) => fixture(
            direction: TextDirection.rtl,
            offset: (_) {},
            commit: () => commits++,
            cancel: () => cancellations++,
            enabled: enabled,
            scope: scope,
          );
      await tester.pumpWidget(build());
      final gesture = await begin(tester);
      await gesture.moveBy(const Offset(-20, 0));

      if (reason == 'read only') {
        await tester.pumpWidget(build(enabled: false));
      } else if (reason == 'field changed') {
        await tester.pumpWidget(build(scope: 'new-column'));
      } else if (reason == 'Escape') {
        await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      }
      if (reason == 'pointer cancelled') {
        await gesture.cancel();
      } else {
        await gesture.up();
      }
      await tester.pump();

      expect(cancellations, 1);
      expect(commits, 0);
    });
  }
}
