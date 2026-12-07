import 'package:appflowy/plugins/document/application/document_comment_repository.dart';
import 'package:appflowy/plugins/document/presentation/document_discussion_markers.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:appflowy_editor/appflowy_editor.dart';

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
  test('nested anchors retain their own IDs under the rendered parent', () {
    final page = DocumentDiscussionPage(
      comments: [
        entry('p', 'p', 'parent'),
        entry('a', 'a', 'child'),
        entry('b', 'b', 'child'),
        entry('c', 'c', 'deep'),
        entry('d', 'd', 'duplicate'),
      ],
      currentUserId: '1',
      canComment: true,
      workspaceId: 'workspace',
      anchorStatuses: {
        for (final id in ['parent', 'child', 'deep', 'duplicate'])
          id: DocumentDiscussionAnchorStatus.attached,
      },
    );
    final document = Document(root: Node(type: 'page', children: [
      Node(type: 'paragraph', id: 'parent', children: [
        Node(type: 'paragraph', id: 'child', children: [
          Node(type: 'paragraph', id: 'deep'),
        ],),
        Node(type: 'paragraph', id: 'duplicate'),
      ],),
      Node(type: 'paragraph', id: 'duplicate'),
    ],),);
    final groups = discussionMarkerGroups(page, document);
    expect(groups.keys, ['parent']);
    expect(groups['parent']!.map((target) => target.blockId), ['parent', 'child', 'deep']);
    expect(groups['parent']!.map((target) => target.count), [1, 2, 1]);
    expect(groups['parent']!.last.relativePath, [0, 0]);
  });

  test('only unique live top-level IDs can display markers', () {
    final page = DocumentDiscussionPage(
      comments: [
        entry('a', 'a', 'top'),
        entry('b', 'b', 'duplicate'),
        entry('c', 'c', 'nested'),
      ],
      currentUserId: '1',
      canComment: true,
      workspaceId: 'workspace',
      anchorStatuses: {
        'top': DocumentDiscussionAnchorStatus.attached,
        'duplicate': DocumentDiscussionAnchorStatus.attached,
        'nested': DocumentDiscussionAnchorStatus.attached,
      },
    );
    final document = Document(root: Node(type: 'page', children: [
      Node(type: 'paragraph', id: 'top'),
      Node(type: 'paragraph', id: 'duplicate'),
      Node(type: 'paragraph', children: [
        Node(type: 'paragraph', id: 'duplicate'),
        Node(type: 'paragraph', id: 'nested'),
      ],),
    ],),);
    expect(topLevelDiscussionCounts(page, document), {'top': 1});
  });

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
