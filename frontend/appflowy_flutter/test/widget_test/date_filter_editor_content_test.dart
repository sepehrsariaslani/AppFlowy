import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/field/filter_entities.dart';
import 'package:appflowy/plugins/database/grid/application/filter/filter_editor_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/widgets/filter/choicechip/date.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:bloc_test/bloc_test.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'test_material_app.dart';

class _FilterBloc extends MockBloc<FilterEditorEvent, FilterEditorState>
    implements FilterEditorBloc {}

void main() {
  setUpAll(() async {
    EasyLocalization.logger.enableLevels = [];
    SharedPreferences.setMockInitialValues({});
    await EasyLocalization.ensureInitialized();
  });

  final cases = <DateFilterConditionPB, bool>{
    DateFilterConditionPB.DateStartIsEmpty: false,
    DateFilterConditionPB.DateStartIsNotEmpty: false,
    DateFilterConditionPB.DateEndIsEmpty: false,
    DateFilterConditionPB.DateEndIsNotEmpty: false,
    DateFilterConditionPB.DateStartsOn: true,
    DateFilterConditionPB.DateEndsBetween: true,
  };

  for (final entry in cases.entries) {
    testWidgets('date condition ${entry.key} shows picker: ${entry.value}',
        (tester) async {
      final bloc = _FilterBloc();
      final filter = DateTimeFilter(
        filterId: 'filter',
        fieldId: 'field',
        fieldType: FieldType.DateTime,
        condition: entry.key,
      );
      final state = FilterEditorState(
        viewId: 'view',
        filters: [filter],
        fields: [
          FieldInfo.initial(
            FieldPB(
              id: 'field',
              name: 'Date',
              fieldType: FieldType.DateTime,
            ),
          ),
        ],
      );
      whenListen(
        bloc,
        const Stream<FilterEditorState>.empty(),
        initialState: state,
      );
      await tester.pumpWidget(
        WidgetTestApp(
          child: BlocProvider<FilterEditorBloc>.value(
            value: bloc,
            child: const SizedBox(
              width: 300,
              child: DateFilterEditor(filterId: 'filter'),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final picker = find.byWidgetPredicate(
        (widget) =>
            widget is AppFlowyPopover &&
            widget.constraints.maxWidth == 260 &&
            widget.constraints.maxHeight == 620,
      );
      expect(picker, entry.value ? findsOneWidget : findsNothing);
    });
  }
}
