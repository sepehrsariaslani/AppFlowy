import 'package:appflowy/plugins/database/board/presentation/widgets/board_new_column_field.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('board column input submits only a committed nonblank name', (
    tester,
  ) async {
    final names = <String>[];
    final controller = TextEditingController();
    final focus = FocusNode();
    addTearDown(controller.dispose);
    addTearDown(focus.dispose);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: BoardNewColumnField(
            controller: controller,
            focusNode: focus,
            onCreateGroup: names.add,
          ),
        ),
      ),
    );
    final input = find.byType(TextField);
    await tester.enterText(input, '   ');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();
    expect(names, isEmpty);
    expect(tester.widget<TextField>(input).focusNode?.hasFocus, isTrue);

    tester.testTextInput.updateEditingValue(
      const TextEditingValue(
        text: 'کا',
        selection: TextSelection.collapsed(offset: 2),
        composing: TextRange(start: 0, end: 2),
      ),
    );
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();
    expect(names, isEmpty);
    expect(tester.widget<TextField>(input).focusNode?.hasFocus, isTrue);

    await tester.enterText(input, 'کار جدید');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();
    expect(names, ['کار جدید']);
    expect(focus.hasFocus, isFalse);
    await tester.pumpWidget(const SizedBox.shrink());
  });
}
