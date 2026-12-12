/// Normalization for matching without modifying the user's stored text.
class PersianSearch {
  static String normalize(String value) {
    final buffer = StringBuffer();
    for (final rune in value.toLowerCase().runes) {
      if (rune >= 0x06f0 && rune <= 0x06f9) {
        buffer.writeCharCode(0x30 + rune - 0x06f0);
      } else if (rune >= 0x0660 && rune <= 0x0669) {
        buffer.writeCharCode(0x30 + rune - 0x0660);
      } else if (rune == 0x064a || rune == 0x0649) {
        buffer.write('ی');
      } else if (rune == 0x0643) {
        buffer.write('ک');
      } else if (rune == 0x200c || rune == 0x200d || rune == 0x0640 ||
          (rune >= 0x064b && rune <= 0x065f)) {
        continue;
      } else {
        buffer.writeCharCode(rune);
      }
    }
    return buffer.toString().replaceAll(RegExp(r'\s+'), ' ').trim();
  }
  static String compact(String value) => normalize(value).replaceAll(' ', '');
  static bool matches(String value, String query) {
    final needle = compact(query);
    return needle.isNotEmpty && compact(value).contains(needle);
  }
  static int rank(String value, String query) {
    final title = compact(value), needle = compact(query);
    return title == needle ? 0 : title.startsWith(needle) ? 1 : 2;
  }

  /// Prepares a title for numeric Persian sorting without changing its text.
  static List<String> naturalSortKey(String value) => _namePieces
      .allMatches(normalize(value))
      .map((part) => part.group(0)!)
      .toList(growable: false);

  static final _namePieces = RegExp('[0-9]+|[^0-9]+');
  static final _nameDigits = RegExp(r'^[0-9]+$');
  static final _leadingZeroes = RegExp('^0+(?=[0-9])');
  static const _persianAlphabet = 'اآبپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی';

  static String _persianSortKey(String text) => String.fromCharCodes(text.runes.map((rune) {
        final index = _persianAlphabet.indexOf(String.fromCharCode(rune));
        return index == -1 ? rune : 0x0600 + index;
      }),);

  static int compareNaturalKeys(List<String> first, List<String> second) {
    for (var index = 0; index < first.length && index < second.length; index++) {
      final a = first[index];
      final b = second[index];
      int comparison;
      if (_nameDigits.hasMatch(a) && _nameDigits.hasMatch(b)) {
        final left = a.replaceFirst(_leadingZeroes, '');
        final right = b.replaceFirst(_leadingZeroes, '');
        comparison = left.length.compareTo(right.length);
        if (comparison == 0) {
          comparison = left.compareTo(right);
        }
      } else {
        comparison = _persianSortKey(a).compareTo(_persianSortKey(b));
      }
      if (comparison != 0) {
        return comparison;
      }
    }
    return first.length.compareTo(second.length);
  }
}
