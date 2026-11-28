import 'package:appflowy/mobile/presentation/selection_menu/slash_search.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('matches Persian and Arabic keyboard variants', () {
    expect(matchesSlashSearch('ليست', ['لیست']), isTrue);
    expect(matchesSlashSearch('كُد', ['کد']), isTrue);
    expect(matchesSlashSearch('زير صفحه', ['زیر‌صفحه']), isTrue);
  });

  test('matches localized digits and English case', () {
    expect(matchesSlashSearch('عنوان ۲', ['عنوان 2']), isTrue);
    expect(matchesSlashSearch('عنوان ٣', ['عنوان ۳']), isTrue);
    expect(matchesSlashSearch('CODE', ['code block']), isTrue);
  });

  test('empty and unrelated queries', () {
    expect(matchesSlashSearch('  ‌', ['متن']), isTrue);
    expect(matchesSlashSearch('جدول', ['متن', 'paragraph']), isFalse);
    expect(normalizeSlashSearch('کـد'), 'کد');
  });
}
