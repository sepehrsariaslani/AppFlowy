import 'dart:convert';

import 'package:appflowy/plugins/document/presentation/editor_plugins/simple_table/simple_table.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_editor/appflowy_editor.dart';

extension PasteFromInAppJson on EditorState {
  Future<bool> pasteInAppJson(String inAppJson) async {
    try {
      if (isDisposed || !editable || selection == null) return false;
      final nodes = Document.fromJson(jsonDecode(inAppJson)).root.children;

      // skip pasting a table block to another table block
      final containsTable =
          nodes.any((node) => node.type == SimpleTableBlockKeys.type);
      if (containsTable) {
        // getSelectedNodes(withCopy: false) slices live node deltas.
        // Validation must never mutate the original selection.
        final selectedNodes = getNodesInSelection(selection!.normalized);
        if (selectedNodes.any((node) => node.parentTableNode != null)) {
          return false;
        }
      }

      if (nodes.isEmpty) {
        Log.info('pasteInAppJson: nodes is empty');
        return false;
      }
      if (nodes.length == 1) {
        Log.info('pasteInAppJson: single line node');
        await pasteSingleLineNode(nodes.first);
      } else {
        Log.info('pasteInAppJson: multi line nodes');
        await pasteMultiLineNodes(nodes.toList());
      }
      return true;
    } catch (e) {
      Log.error(
        'Failed to paste in app json (${inAppJson.length} characters)',
      );
    }
    return false;
  }
}
