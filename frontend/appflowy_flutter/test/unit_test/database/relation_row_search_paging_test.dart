import 'package:appflowy/plugins/database/application/cell/bloc/relation_row_search_paging.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('search covers rows beyond the first visible batch', () {
    final rows = List<String>.generate(125, (index) => 'Page $index');

    final firstBatch = visibleRelationRows(rows, relationRowSearchPageSize);
    final matchingRows = filterRelationRows(
      rows: rows,
      query: 'PAGE 124',
      titleOf: (row) => row,
    );

    expect(firstBatch, hasLength(relationRowSearchPageSize));
    expect(firstBatch, isNot(contains('Page 124')));
    expect(matchingRows, ['Page 124']);
  });

  test('visible batches advance and stop at the result count', () {
    final rows = List<int>.generate(125, (index) => index);
    final firstBatch = visibleRelationRows(rows, relationRowSearchPageSize);
    final secondLimit = nextRelationRowsVisibleCount(
      currentCount: firstBatch.length,
      totalCount: rows.length,
    );
    final secondBatch = visibleRelationRows(rows, secondLimit);
    final finalLimit = nextRelationRowsVisibleCount(
      currentCount: secondLimit,
      totalCount: rows.length,
    );

    expect(firstBatch, hasLength(50));
    expect(secondBatch, hasLength(100));
    expect(secondBatch.last, 99);
    expect(finalLimit, 125);
  });

  test('search matches mixed Persian and Arabic titles without rewriting them', () {
    const rows = ['پيگيری کار ۱۲', 'پیگیری كار ١٢', 'جلسه ۳'];
    final matchingRows = filterRelationRows(
      rows: rows,
      query: 'پیگیری کار 12',
      titleOf: (row) => row,
    );

    expect(matchingRows, rows.take(2));
    expect(rows[1], 'پیگیری كار ١٢');
  });

  test('search trims the query and matches case-insensitively', () {
    final matchingRows = filterRelationRows(
      rows: const ['Alpha', 'Beta', 'Gamma'],
      query: '  bEtA  ',
      titleOf: (row) => row,
    );

    expect(matchingRows, ['Beta']);
  });
}
