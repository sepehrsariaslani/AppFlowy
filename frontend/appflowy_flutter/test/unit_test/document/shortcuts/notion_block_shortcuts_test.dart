import 'package:appflowy/plugins/document/presentation/editor_plugins/shortcuts/notion_block_shortcuts.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/toggle/toggle_block_shortcuts.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('numeric shortcuts are registered with valid digit bindings', () {
    expect(notionBlockShortcuts.length, 7);
    for (final command in notionBlockShortcuts) {
      expect(command.keybindings.single.keyCode, isPositive);
    }
  });

  test('conversion preserves Persian text and selection', () async {
    final document = Document.blank()
      ..insert([0], [paragraphNode(text: 'سلام دنیا')]);
    final state = EditorState(document: document);
    addTearDown(state.dispose);
    final selection = Selection.collapsed(Position(path: [0], offset: 2));
    state.selection = selection;
    expect(applyNotionBlockShortcut(state, 2), KeyEventResult.handled);
    await Future<void>.delayed(Duration.zero);
    final heading = document.root.children.first;
    expect(heading.type, HeadingBlockKeys.type);
    expect(heading.attributes[HeadingBlockKeys.level], 2);
    expect(heading.delta!.toPlainText(), 'سلام دنیا');
    expect(state.selection, selection);
    expect(applyNotionBlockShortcut(state, 4), KeyEventResult.handled);
    await Future<void>.delayed(Duration.zero);
    final todo = document.root.children.first;
    expect(todo.type, TodoListBlockKeys.type);
    expect(todo.attributes[TodoListBlockKeys.checked], false);
    expect(toggleToggleListCommand.execute(state), KeyEventResult.handled);
    await Future<void>.delayed(Duration.zero);
    expect(document.root.children.first.attributes[TodoListBlockKeys.checked], true);
  });

  test('read-only editor and nested blocks are not converted', () {
    final document = Document.blank()
      ..insert([0], [
        bulletedListNode(text: 'parent', children: [paragraphNode(text: 'child')]),
      ]);
    final state = EditorState(document: document);
    addTearDown(state.dispose);
    state.selection = Selection.collapsed(Position(path: [0], offset: 1));
    expect(applyNotionBlockShortcut(state, 1), KeyEventResult.ignored);
    expect(document.root.children.first.children.length, 1);
    state.editable = false;
    state.selection = Selection.collapsed(Position(path: [0, 0], offset: 1));
    expect(applyNotionBlockShortcut(state, 1), KeyEventResult.ignored);
  });
}
