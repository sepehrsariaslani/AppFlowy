import 'package:appflowy/plugins/database/forms/form_response_receipts.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('optional respondent and active question metadata round trip', () {
    final receipt = FormResponseReceipt(
      rowId: 'row', submittedAt: DateTime.utc(2026, 12, 3),
      respondentId: '123', activeQuestionIds: ['a', 'b'],
    );
    final decoded = FormResponseReceipt.fromJson(receipt.toJson());
    expect(decoded.respondentId, '123');
    expect(decoded.activeQuestionIds, ['a', 'b']);
    expect(() => decoded.activeQuestionIds!.add('c'), throwsUnsupportedError);
    final legacy = FormResponseReceipt.fromJson({
      'row_id': 'old', 'submitted_at_ms': 1,
    });
    expect(legacy.respondentId, isNull);
    expect(legacy.activeQuestionIds, isNull);
    expect(() => FormResponseReceipt.fromJson({
      ...receipt.toJson(), 'respondent_id': 'email@example.com',
    }), throwsFormatException,);
    expect(() => FormResponseReceipt.fromJson({
      ...receipt.toJson(), 'active_question_ids': ['a', 'a'],
    }), throwsFormatException,);
  });

  final time = DateTime.utc(2026, 12, 3, 10);
  FormResponseReceipt receipt(String id) =>
      FormResponseReceipt(rowId: id, submittedAt: time);

  test('round trip and retry preserve exactly one entry per row', () {
    final original = FormResponseReceipts.read({}, viewId: 'view');
    final saved = original.add(receipt('a')).add(receipt('a')).add(receipt('b'));
    final loaded = FormResponseReceipts.read(
      {formResponseReceiptsKey: saved.toJson()},
      viewId: 'view',
    );
    expect(loaded.entries.map((entry) => entry.rowId), ['a', 'b']);
    expect(loaded.entries.first.submittedAt, time);
    expect(original.entries, isEmpty);
  });

  test('duplicated view never counts source-view responses', () {
    final source = FormResponseReceipts.read({}, viewId: 'source').add(receipt('a'));
    final duplicate = FormResponseReceipts.read(
      {formResponseReceiptsKey: source.toJson()},
      viewId: 'copy',
    );
    expect(duplicate.entries, isEmpty);
    expect(duplicate.add(receipt('b')).entries.single.rowId, 'b');
  });

  test('report excludes ordinary and unavailable rows', () {
    final saved = FormResponseReceipts.read({}, viewId: 'view')
        .add(receipt('form'))
        .add(receipt('deleted-or-filtered'));
    expect(
      saved.matchingRows(['form', 'ordinary']).map((entry) => entry.rowId),
      ['form'],
    );
  });

  test('unsupported and duplicate metadata fail closed', () {
    final valid = FormResponseReceipts.read({}, viewId: 'view').add(receipt('a'));
    expect(
      () => FormResponseReceipts.read(
        {formResponseReceiptsKey: {...valid.toJson(), 'version': 2}},
        viewId: 'view',
      ),
      throwsFormatException,
    );
    expect(
      () => FormResponseReceipts.read(
        {
          formResponseReceiptsKey: {
            ...valid.toJson(),
            'entries': [receipt('a').toJson(), receipt('a').toJson()],
          },
        },
        viewId: 'view',
      ),
      throwsFormatException,
    );
  });

  test('bounded index refuses to silently discard earlier receipts', () {
    var saved = FormResponseReceipts.read({}, viewId: 'view');
    for (var index = 0; index < maxFormResponseReceipts; index++) {
      saved = saved.add(receipt('row-$index'));
    }
    expect(saved.add(receipt('row-0')).entries.length, maxFormResponseReceipts);
    expect(() => saved.add(receipt('new')), throwsStateError);
  });

  test('seven local calendar days include zero days and exclude older rows', () {
    final now = DateTime(2026, 12, 3, 12);
    final days = formResponseLastSevenDays([
      FormResponseReceipt(rowId: 'today', submittedAt: now.toUtc()),
      FormResponseReceipt(rowId: 'first', submittedAt: DateTime(2026, 11, 27, 12).toUtc()),
      FormResponseReceipt(rowId: 'old', submittedAt: DateTime(2026, 11, 26, 12).toUtc()),
    ], now,);
    expect(days.length, 7);
    expect(days.map((day) => day.count), [1, 0, 0, 0, 0, 0, 1]);
  });
}
