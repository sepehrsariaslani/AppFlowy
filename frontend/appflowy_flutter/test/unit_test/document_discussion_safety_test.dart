import 'package:appflowy/plugins/document/application/document_comment_repository.dart';
import 'package:appflowy_backend/protobuf/flowy-document/entities.pb.dart';
import 'package:flutter_test/flutter_test.dart';

DocumentDiscussionComment comment(
  String id,
  String thread, {
  String? replyTo,
  int revision = 0,
  bool resolved = false,
}) =>
    DocumentDiscussionComment(
      id: id,
      threadId: thread,
      authorId: '1',
      authorName: 'Test',
      body: 'متن',
      createdAt: DateTime.utc(2026, 12, 2),
      replyTo: replyTo,
      revision: revision,
      resolved: resolved,
    );

void main() {
  test('block attachment survives serialization, edit and resolution', () {
    final original = DocumentDiscussionComment(
      id: 'root', threadId: 'root', authorId: '1', authorName: 'Test',
      body: 'متن', createdAt: DateTime.utc(2026, 12, 2), anchorBlockId: 'block-1',
    );
    final decoded = DocumentDiscussionComment.fromJson(original.toJson());
    expect(decoded.withBody('جدید').withResolved(true).anchorBlockId, 'block-1');
    expect(comment('root', 'root').anchorBlockId, isNull);
  });

  test('anchor must reach the exact document root through child membership', () {
    final document = DocumentDataPB(
      pageId: 'page',
      blocks: {
        'page': BlockPB(id: 'page', childrenId: 'root-children'),
        'block': BlockPB(id: 'block', parentId: 'page', childrenId: 'block-children'),
        'orphan': BlockPB(id: 'orphan', parentId: 'page'),
      },
      meta: MetaPB(childrenMap: {'root-children': ChildrenPB(children: ['block'])}),
    );
    expect(documentDiscussionAnchorExists(document, 'block'), isTrue);
    expect(documentDiscussionAnchorExists(document, 'page'), isFalse);
    expect(documentDiscussionAnchorExists(document, 'orphan'), isFalse);
    expect(documentDiscussionAnchorExists(document, 'missing'), isFalse);
    document.meta.childrenMap['root-children']!.children.clear();
    expect(documentDiscussionAnchorExists(document, 'block'), isFalse);
  });

  test('deletion captures all descendant revisions but not other threads', () {
    final comments = [
      comment('root', 'root'),
      comment('reply', 'root', replyTo: 'root', revision: 3),
      comment('child', 'root', replyTo: 'reply', revision: 4),
      comment('other', 'other'),
    ];
    expect(documentDiscussionDeletionRevisions(comments, 'root'), {
      'root': 0, 'reply': 3, 'child': 4,
    });
    expect(documentDiscussionDeletionRevisions(comments, 'reply'), {
      'reply': 3, 'child': 4,
    });
    expect(() => validateDocumentDiscussionGraph(comments), returnsNormally);
  });

  test('new or edited replies change the confirmed deletion set', () {
    final original = [comment('root', 'root')];
    final before = documentDiscussionDeletionRevisions(original, 'root');
    final after = documentDiscussionDeletionRevisions(
      [
        ...original,
        comment('new', 'root', replyTo: 'root'),
      ],
      'root',
    );
    expect(after, isNot(equals(before)));
  });

  test('cyclic, orphaned and cross-thread parents fail closed', () {
    final root = comment('root', 'root');
    for (final invalid in [
      [root, comment('a', 'root', replyTo: 'b'), comment('b', 'root', replyTo: 'a')],
      [root, comment('a', 'root', replyTo: 'missing')],
      [root, comment('other', 'other'), comment('a', 'root', replyTo: 'other')],
    ]) {
      expect(() => validateDocumentDiscussionGraph(invalid), throwsA(isA<DocumentCommentException>()));
    }
  });
}
