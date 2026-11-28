import 'package:appflowy/plugins/document/presentation/editor_plugins/shortcuts/notion_block_shortcuts.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/toggle/toggle_block_shortcuts.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/toggle/toggle_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/quote/quote_block_component.dart';
import 'package:appflowy_editor_plugins/appflowy_editor_plugins.dart' show CodeBlockKeys;
import 'package:appflowy_editor/appflowy_editor.dart' hide QuoteBlockKeys, quoteNode;
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('numeric shortcuts are registered with valid digit bindings', () {
    expect(notionBlockShortcuts.length, 10);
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

  test('toggle, code and quote preserve text and selection', () async {
    final document = Document.blank()..insert([0], [paragraphNode(text: 'سلام code')]);
    final state = EditorState(document: document);
    addTearDown(state.dispose);
    final selection = Selection.collapsed(Position(path: [0], offset: 2));
    state.selection = selection;
    for (final (index, type) in [(7, ToggleListBlockKeys.type), (8, CodeBlockKeys.type), (9, QuoteBlockKeys.type), (0, ParagraphBlockKeys.type)]) {
      expect(applyNotionBlockShortcut(state, index), KeyEventResult.handled);
      await Future<void>.delayed(Duration.zero);
      final node = document.root.children.first;
      expect(node.type, type);
      expect(node.delta!.toPlainText(), 'سلام code');
      expect(state.selection, selection);
    }
  });

  test('multiple sibling blocks convert together without changing existing matching blocks', () async {
    final document = Document.blank()..insert([0], [
      paragraphNode(text: 'اول'),
      headingNode(level: 2, text: 'دوم'),
      paragraphNode(text: 'سوم'),
    ]);
    final state = EditorState(document: document);
    addTearDown(state.dispose);
    final middleId = document.root.children.elementAt(1).id;
    final selection = Selection(start: Position(path: [0], offset: 0), end: Position(path: [2], offset: 2));
    state.selection = selection;
    expect(applyNotionBlockShortcut(state, 2), KeyEventResult.handled);
    await Future<void>.delayed(Duration.zero);
    expect(document.root.children.map((n) => n.type), everyElement(HeadingBlockKeys.type));
    expect(document.root.children.map((n) => n.delta!.toPlainText()), ['اول', 'دوم', 'سوم']);
    expect(document.root.children.elementAt(1).id, middleId);
    expect(state.selection, selection);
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

  test('toolbar and shortcut share eligibility and mixed type state', () async {
    final document = Document.blank()..insert([0], [
      paragraphNode(text: 'اول'),
      headingNode(level: 2, text: 'دوم'),
    ]);
    final state = EditorState(document: document);
    addTearDown(state.dispose);
    state.selection = Selection(
      start: Position(path: [0], offset: 0),
      end: Position(path: [1], offset: 2),
    );
    expect(notionConvertibleNodes(state).length, 2);
    expect(notionSelectedBlockType(state), isNull);
    expect(applyNotionBlockShortcut(state, 5), KeyEventResult.handled);
    await Future<void>.delayed(Duration.zero);
    expect(notionSelectedBlockType(state), 5);
    expect(document.root.children.map((node) => node.delta!.toPlainText()), ['اول', 'دوم']);
  });

  test('toolbar selection is not eligible when read only', () {
    final state = EditorState(
      document: Document.blank()..insert([0], [paragraphNode(text: 'سلام')]),
    );
    addTearDown(state.dispose);
    state.selection = Selection.collapsed(Position(path: [0], offset: 1));
    expect(notionSelectedBlockType(state), 0);
    state.editable = false;
    expect(notionConvertibleNodes(state), isEmpty);
    expect(notionSelectedBlockType(state), isNull);
  });

}
