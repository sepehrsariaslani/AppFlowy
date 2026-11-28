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
}
