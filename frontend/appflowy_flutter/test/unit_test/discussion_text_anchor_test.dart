import 'package:appflowy/plugins/document/application/discussion_text_anchor.dart';
import 'package:appflowy/plugins/document/application/document_comment_repository.dart';
import 'package:appflowy_backend/protobuf/flowy-document/entities.pb.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('Persian quote survives serialization and comment edit/resolve', () {
    final anchor = DiscussionTextAnchor.capture(
      blockType: 'paragraph', text: 'سلام دنیا', start: 5, end: 9,
    )!;
    final comment = DocumentDiscussionComment(
      id: 'root', threadId: 'root', authorId: '1', authorName: 'Test',
      body: 'نظر', createdAt: DateTime.utc(2026, 12, 3),
      anchorBlockId: 'block', textAnchor: anchor,
    );
    final decoded = DocumentDiscussionComment.fromJson(comment.toJson());
    expect(decoded.withBody('جدید').withResolved(true).textAnchor, anchor);
    expect(anchor.quote, 'دنیا');
    expect(anchor.matches('paragraph', 'سلام دنیا'), isTrue);
    expect(anchor.matches('paragraph', 'سلام دنیا دنیا'), isFalse);
    expect(anchor.matches('heading', 'سلام دنیا'), isFalse);
  });
  test('rejects split surrogate, whitespace and unsupported inline structures', () {
    expect(DiscussionTextAnchor.capture(blockType: 'paragraph', text: 'a😀b', start: 2, end: 3), isNull);
    expect(DiscussionTextAnchor.capture(blockType: 'paragraph', text: 'a😀b', start: 1, end: 3)?.quote, '😀');
    expect(DiscussionTextAnchor.capture(blockType: 'paragraph', text: '   ', start: 0, end: 2), isNull);
    expect(discussionPlainText([{'insert': {'mention': 'id'}}]), isNull);
    expect(discussionPlainText([{'insert': 'a', 'attributes': {'mention': 'id'}}]), isNull);
    expect(discussionPlainText([{'insert': 'سلام', 'attributes': {'bold': true}}, {'insert': ' دنیا'}]), 'سلام دنیا');
  });
  test('external delta takes precedence and missing external text fails closed', () {
    final doc = DocumentDataPB(
      blocks: {'block': BlockPB(id: 'block', ty: 'paragraph',
        data: '{"delta":[{"insert":"old"}]}', externalType: 'text', externalId: 'ext',),},
      meta: MetaPB(textMap: {'ext': '[{"insert":"new"}]'}),
    );
    expect(discussionPersistedText(doc, 'block'), 'new');
    doc.meta.textMap.clear();
    expect(discussionPersistedText(doc, 'block'), isNull);
  });
}
