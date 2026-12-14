import 'package:appflowy/plugins/database/board/presentation/board_page.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'test_material_app.dart';

void main() {
  testWidgets('board column input submits only a committed nonblank name', (
    tester,
  ) async {
    final names = <String>[];
    final scroll = ScrollController();
    addTearDown(scroll.dispose);
    await tester.pumpWidget(
      WidgetTestApp(
        child: SingleChildScrollView(
          controller: scroll,
          scrollDirection: Axis.horizontal,
          child: BoardTrailing(
            scrollController: scroll,
            onCreateGroup: names.add,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byType(FlowyIconButton));
    await tester.pumpAndSettle();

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
    expect(input, findsNothing);
    await tester.pumpWidget(const SizedBox.shrink());
  });
}
