import 'package:appflowy/plugins/document/presentation/editor_plugins/toolbar_item/custom_format_toolbar_items.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('format control reflects the real selection attributes', () async {
    final state = EditorState(
      document: Document.blank()..insert([0], [paragraphNode(text: 'سلام')]),
    );
    addTearDown(state.dispose);
    final selection = Selection(
      start: Position(path: [0], offset: 0),
      end: Position(path: [0], offset: 4),
    );
    state.selection = selection;
    expect(isNotionInlineFormatSelected(state, 'strikethrough'), isFalse);
    await state.toggleAttribute('strikethrough', selection: selection);
    expect(isNotionInlineFormatSelected(state, 'strikethrough'), isTrue);
    await state.toggleAttribute('strikethrough', selection: selection);
    expect(isNotionInlineFormatSelected(state, 'strikethrough'), isFalse);
  });

  test('stale selection, wrong block and read-only state reject formatting', () {
    final state = EditorState(
      document: Document.blank()..insert([0], [paragraphNode(text: 'متن')]),
    );
    addTearDown(state.dispose);
    final selection = Selection(
      start: Position(path: [0], offset: 0),
      end: Position(path: [0], offset: 2),
    );
    state.selection = selection;
    final id = state.document.root.children.first.id;
    expect(isNotionInlineSelectionCurrent(state, selection, [id]), isTrue);
    expect(isNotionInlineSelectionCurrent(state, selection, ['other']), isFalse);
    state.selection = Selection.collapsed(Position(path: [0], offset: 1));
    expect(isNotionInlineSelectionCurrent(state, selection, [id]), isFalse);
    state.selection = selection;
    state.editable = false;
    expect(isNotionInlineSelectionCurrent(state, selection, [id]), isFalse);
  });
}
