import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('Persian Arabic letters, digits and spaces match', () {
    expect(PersianSearch.matches('فروش كالا ۱۲۳', 'کالا 123'), isTrue);
    expect(PersianSearch.matches('برنامه‌ریزی', 'برنامه ریزی'), isTrue);
    expect(PersianSearch.matches('مديريت', 'مدیریت'), isTrue);
    expect(PersianSearch.matches('سال ٢٠٢٦', '2026'), isTrue);
    expect(PersianSearch.matches('مدیریت', 'فروش'), isFalse);
    expect(PersianSearch.matches('مدیریت', ' '), isFalse);
  });
  test('rank exact before prefix before contains', () {
    expect(PersianSearch.rank('کالا','كالا'), 0);
    expect(PersianSearch.rank('کالاها','كالا'), 1);
    expect(PersianSearch.rank('فروش کالا','كالا'), 2);
  });
}
