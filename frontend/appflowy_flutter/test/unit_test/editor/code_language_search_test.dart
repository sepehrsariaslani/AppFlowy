import 'package:appflowy/plugins/document/presentation/editor_plugins/code_block/code_language_search.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const search = CodeLanguageSearch(['dart', 'javascript', 'python', 'rust']);

  test('search returns canonical language IDs and exact filtered index', () {
    final values = search.filter(' PY ');
    expect(values, ['python']);
    expect(CodeLanguageSearch.indexOf(values, 'PYTHON'), 0);
    expect(CodeLanguageSearch.indexOf(values, 'rust'), -1);
    expect(CodeLanguageSearch.valueAt(values, 0), 'python');
    expect(CodeLanguageSearch.valueAt(values, 3), isNull);
  });

  test('arrow navigation is bounded for an empty or filtered list', () {
    expect(CodeLanguageSearch.nextIndex(3, 0, up: true), -1);
    expect(CodeLanguageSearch.nextIndex(3, 1, up: false), 0);
    expect(CodeLanguageSearch.nextIndex(0, 3, up: true), 2);
    expect(CodeLanguageSearch.nextIndex(2, 3, up: false), 0);
    expect(CodeLanguageSearch.nextIndex(-1, 3, up: false), 0);
  });

  test('no results cannot be selected', () {
    final values = search.filter('missing');
    expect(values, isEmpty);
    expect(CodeLanguageSearch.valueAt(values, 0), isNull);
  });
}
