/// Keep the engine's language identifiers intact. Search display labels
/// without capitalizing or rewriting the value passed to the renderer.
class CodeLanguageSearch {
  const CodeLanguageSearch(this.languages);
  final List<String> languages;

  List<String> filter(String query) {
    final needle = query.trim().toLowerCase();
    return languages.where((language) =>
        language.toLowerCase().contains(needle),).toList(growable: false);
  }

  static int indexOf(List<String> values, String? language) {
    if (language == null) return -1;
    return values.indexWhere((value) =>
        value.toLowerCase() == language.toLowerCase(),);
  }

  static int nextIndex(int current, int length, {required bool up}) {
    if (length <= 0) return -1;
    if (current < 0 || current >= length) return up ? length - 1 : 0;
    return (current + (up ? -1 : 1)) % length;
  }

  static String? valueAt(List<String> values, int index) =>
      index >= 0 && index < values.length ? values[index] : null;
}
