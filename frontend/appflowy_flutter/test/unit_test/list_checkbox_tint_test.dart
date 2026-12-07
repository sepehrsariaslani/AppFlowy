import 'package:appflowy/plugins/database/domain/list_checkbox_tint.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('matches the unchecked marker only for the selected field', () {
    expect(
      listColorMatchesUnchecked(
        colorFieldId: 'done',
        uncheckedForFieldId: 'done',
      ),
      isTrue,
    );
    expect(
      listColorMatchesUnchecked(
        colorFieldId: 'priority',
        uncheckedForFieldId: 'done',
      ),
      isFalse,
    );
    expect(
      listColorMatchesUnchecked(colorFieldId: null, uncheckedForFieldId: null),
      isFalse,
    );
  });

  test('known checked and unchecked cells use only their selected theme tint', () {
    expect(
      listCheckboxTint(checked: true, matchUnchecked: false),
      ListCheckboxTint.checked,
    );
    expect(listCheckboxTint(checked: false, matchUnchecked: false), isNull);
    expect(listCheckboxTint(checked: true, matchUnchecked: true), isNull);
    expect(
      listCheckboxTint(checked: false, matchUnchecked: true),
      ListCheckboxTint.unchecked,
    );
  });

  test('missing or pending cell data stays neutral in either mode', () {
    expect(listCheckboxTint(checked: null, matchUnchecked: false), isNull);
    expect(listCheckboxTint(checked: null, matchUnchecked: true), isNull);
  });

  test('native mode writes retain unrelated options and bind to the same field', () {
    final extra = {'color_field_id': 'done', 'row_density': 'comfortable'};
    final updated = applyListColorFieldSettings(
      extra,
      fieldId: 'done',
      matchUnchecked: true,
    );
    expect(updated, {...extra, 'color_unchecked_for_field_id': 'done'});
    expect(extra.containsKey('color_unchecked_for_field_id'), isFalse);
    expect(
      applyListColorFieldSettings(updated, fieldId: 'done', matchUnchecked: false),
      extra,
    );
    final switched = applyListColorFieldSettings(updated, fieldId: 'priority');
    expect(switched, {...extra, 'color_field_id': 'priority'});
    expect(
      () => applyListColorFieldSettings(switched, fieldId: 'done', matchUnchecked: true),
      throwsStateError,
    );
    expect(
      applyListColorFieldSettings(updated, fieldId: null),
      {'row_density': 'comfortable'},
    );
  });
}
