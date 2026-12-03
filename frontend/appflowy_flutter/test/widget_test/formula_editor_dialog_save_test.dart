import 'dart:collection';

import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/plugins/database/widgets/formula/formula_editor_dialog.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'test_material_app.dart';

class _FakeFieldController extends Fake implements FieldController {
  @override
  UnmodifiableListView<FieldInfo> get fieldInfos =>
      UnmodifiableListView<FieldInfo>(const []);
}

class _FakeDatabaseController extends Fake implements DatabaseController {
  final _fieldController = _FakeFieldController();

  @override
  FieldController get fieldController => _fieldController;

  @override
  String? formulaForField(String fieldId) => null;

  @override
  RollupDefinition? rollupForField(String fieldId) => null;
}

void main() {
  setUpAll(() async {
    EasyLocalization.logger.enableLevels = [];
    SharedPreferences.setMockInitialValues({});
    await EasyLocalization.ensureInitialized();
  });

  testWidgets(
    'keeps the formula draft open after save failure and allows retry',
    (tester) async {
      final controller = _FakeDatabaseController();
      var attempts = 0;
      Future<FormulaDraft?>? result;

      await tester.pumpWidget(
        WidgetTestApp(
          child: Builder(
            builder: (context) => TextButton(
              onPressed: () {
                result = showFormulaEditorDialog(
                  context: context,
                  databaseController: controller,
                  onSave: (draft) async {
                    attempts += 1;
                    expect(draft.expression, '1 + 1');
                    return attempts == 1 ? 'Save needs retry.' : null;
                  },
                );
              },
              child: const Text('Open editor'),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Open editor'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextFormField).last, '1 + 1');
      await tester.tap(find.byType(FilledButton).last);
      await tester.pumpAndSettle();

      expect(attempts, 1);
      expect(find.byType(AlertDialog), findsOneWidget);
      expect(find.text('Save needs retry.'), findsOneWidget);
      expect(
        tester
            .widget<TextFormField>(find.byType(TextFormField).last)
            .controller!
            .text,
        '1 + 1',
      );

      await tester.tap(find.byType(FilledButton).last);
      await tester.pumpAndSettle();

      expect(attempts, 2);
      expect(find.byType(AlertDialog), findsNothing);
      expect((await result)?.expression, '1 + 1');
    },
  );
}
