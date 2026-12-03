import 'package:appflowy/plugins/document/application/document_comment_repository.dart';
import 'package:appflowy/plugins/document/presentation/document_discussion_markers.dart';
import 'package:flutter_test/flutter_test.dart';

DocumentDiscussionComment entry(String id, String thread, String? block, {
  bool resolved = false,
}) => DocumentDiscussionComment(
  id: id,
  threadId: thread,
  authorId: '1',
  authorName: 'Test',
  body: 'متن',
  createdAt: DateTime.utc(2026, 12, 2),
  anchorBlockId: block,
  resolved: resolved,
  replyTo: id == thread ? null : thread,
);

void main() {
  test('marker counts only open attached thread roots', () {
    final page = DocumentDiscussionPage(
      comments: [
        entry('first', 'first', 'a'),
        entry('second', 'second', 'a'),
        entry('reply', 'first', null),
        entry('closed', 'closed', 'a', resolved: true),
        entry('orphan', 'orphan', 'b'),
        entry('unknown', 'unknown', 'c'),
        entry('general', 'general', null),
      ],
      currentUserId: '1',
      canComment: true,
      workspaceId: 'workspace',
      anchorStatuses: {
        'a': DocumentDiscussionAnchorStatus.attached,
        'b': DocumentDiscussionAnchorStatus.orphaned,
        'c': DocumentDiscussionAnchorStatus.unavailable,
      },
    );
    expect(openDiscussionCounts(page), {'a': 2});
    expect(() => openDiscussionCounts(page)['a'] = 3, throwsUnsupportedError);
  });

  test('missing anchor validation must never display a count', () {
    final page = DocumentDiscussionPage(
      comments: [entry('root', 'root', 'a')],
      currentUserId: '1',
      canComment: false,
      workspaceId: 'workspace',
    );
    expect(openDiscussionCounts(page), isEmpty);
  });
}
