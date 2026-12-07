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
}
