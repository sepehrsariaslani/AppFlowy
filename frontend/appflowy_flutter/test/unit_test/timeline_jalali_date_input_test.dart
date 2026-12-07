import 'package:appflowy/shared/date/localized_date_picker.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  DateTime? parse(String source) => parseAppFlowyJalaliDay(
        source,
        firstDate: DateTime(1900),
        lastDate: DateTime(2200),
      );

  test('maps direct Persian and Arabic digits to the same Gregorian civil day', () {
    expect(parse('۱۴۰۴/۰۱/۰۱'), DateTime(2025, 3, 21));
    expect(parse('١٤٠٤-٠١-٠١'), DateTime(2025, 3, 21));
    expect(parse('1399/12/30'), DateTime(2021, 3, 20));
  });

  test('rejects impossible dates and inputs outside the picker bounds', () {
    for (final input in [
      '۱۴۰۴/۰۷/۳۱',
      '۱۴۰۰/۱۲/۳۰',
      '۱۴۰۴/۱۳/۱',
      '۲۰۲۵-۰۳-۲۱',
      '۱۴۰۴.۰۱.۰۱',
      '۱۴۰۴/۰۱',
    ]) {
      expect(parse(input), isNull, reason: input);
    }
    expect(parseAppFlowyJalaliDay(
      '۱۴۰۴/۰۱/۰۱',
      firstDate: DateTime(2025, 3, 22),
      lastDate: DateTime(2026),
    ), isNull,);
  });
}
