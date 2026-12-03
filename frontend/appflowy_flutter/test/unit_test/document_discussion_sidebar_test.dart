import 'package:appflowy/plugins/document/presentation/document_comments.dart';
import 'package:appflowy/plugins/document/presentation/document_discussion_sidebar.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('sidebar leaves room for the editor and handles narrow windows', () {
    expect(discussionSidebarWidth(600), 600);
    expect(discussionSidebarWidth(720), 320);
    expect(discussionSidebarWidth(1000), 360);
    expect(discussionSidebarWidth(1800), 400);
  });

  test('a detached old page cannot unregister a newer host', () {
    final controller = DiscussionSidebarController();
    final editor = EditorState(document: Document.blank());
    final old = Object();
    final current = Object();
    var calls = 0;
    controller.attach(old, (_, __, ___, ____, _____) => false);
    controller.attach(current, (source, selected, filter, repository, textAnchor) {
      expect(source, same(editor));
      expect(selected, 'block');
      expect(filter, 'block');
      calls++;
      return true;
    });
    controller.detach(old);
    expect(controller.open(editor: editor, selectedBlockId: 'block', blockFilter: 'block'), isTrue);
    expect(calls, 1);
    controller.detach(current);
    expect(controller.open(editor: editor), isFalse);
    editor.dispose();
  });
}
