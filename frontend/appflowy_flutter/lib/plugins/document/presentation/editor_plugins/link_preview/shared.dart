import 'package:appflowy/plugins/document/presentation/editor_plugins/link_embed/link_embed_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_editor_plugins/appflowy_editor_plugins.dart';
import 'notion_media_url.dart';

Node? _currentLinkPreview(EditorState editor, Node node) {
  if (editor.isDisposed || !editor.editable) return null;
  final current = editor.getNodeAtPath(node.path);
  if (current == null || current.id != node.id ||
      current.type != LinkPreviewBlockKeys.type ||
      current.attributes[LinkPreviewBlockKeys.url] !=
          node.attributes[LinkPreviewBlockKeys.url] ||
      current.children.isNotEmpty) {
    return null;
  }
  return current;
}

Future<void> convertUrlPreviewNodeToLink(
  EditorState editorState,
  Node node,
) async {
  final current = _currentLinkPreview(editorState, node);
  if (current == null) return;
  final rawUrl = current.attributes[LinkPreviewBlockKeys.url];
  if (rawUrl is! String || rawUrl.isEmpty) return;
  final url = rawUrl;
  final target = parseNotionMediaUrl(url, allowMissingScheme: true);
  if (target == null) return;
  final delta = Delta()
    ..insert(
      url,
      attributes: {
        AppFlowyRichTextKeys.href: target.toString(),
      },
    );
  final transaction = editorState.transaction;
  transaction
    ..insertNode(node.path, paragraphNode(delta: delta))
    ..deleteNode(current);
  transaction.afterSelection = Selection.collapsed(
    Position(
      path: node.path,
      offset: url.length,
    ),
  );
  return editorState.apply(transaction);
}

Future<void> convertUrlPreviewNodeToMention(
  EditorState editorState,
  Node node,
) async {
  final current = _currentLinkPreview(editorState, node);
  if (current == null) return;
  final rawUrl = current.attributes[LinkPreviewBlockKeys.url];
  if (rawUrl is! String || rawUrl.isEmpty) return;
  final url = rawUrl;
  final target = parseNotionMediaUrl(url, allowMissingScheme: true);
  if (target == null) return;
  final delta = Delta()
    ..insert(
      MentionBlockKeys.mentionChar,
      attributes: {
        MentionBlockKeys.mention: {
          MentionBlockKeys.type: MentionType.externalLink.name,
          MentionBlockKeys.url: target.toString(),
        },
      },
    );
  final transaction = editorState.transaction;
  transaction
    ..insertNode(node.path, paragraphNode(delta: delta))
    ..deleteNode(current);
  transaction.afterSelection = Selection.collapsed(
    Position(
      path: node.path,
      offset: MentionBlockKeys.mentionChar.length,
    ),
  );
  return editorState.apply(transaction);
}

Future<void> removeUrlPreviewLink(
  EditorState editorState,
  Node node,
) async {
  final current = _currentLinkPreview(editorState, node);
  if (current == null) return;
  final rawUrl = current.attributes[LinkPreviewBlockKeys.url];
  if (rawUrl is! String || rawUrl.isEmpty) return;
  final url = rawUrl;
  final delta = Delta()..insert(url);
  final transaction = editorState.transaction;
  transaction
    ..insertNode(node.path, paragraphNode(delta: delta))
    ..deleteNode(current);
  transaction.afterSelection = Selection.collapsed(
    Position(
      path: node.path,
      offset: url.length,
    ),
  );
  return editorState.apply(transaction);
}

Future<void> convertUrlToLinkPreview(
  EditorState editorState,
  Selection selection,
  String url, {
  String? previewType,
}) async {
  if (editorState.isDisposed || !editorState.editable ||
      !selection.isSingle || selection.isCollapsed ||
      parseNotionMediaUrl(url, allowMissingScheme: true) == null) {
    return;
  }
  final node = editorState.getNodeAtPath(selection.end.path);
  final delta = node?.delta;
  if (node == null || delta == null || node.children.isNotEmpty ||
      node.type != ParagraphBlockKeys.type) {
    return;
  }
  final start = selection.startIndex;
  final end = selection.endIndex;
  if (start < 0 || end > delta.length || start >= end ||
      editorState.getTextInSelection(selection).join() != url) {
    return;
  }
  final before = delta.slice(0, start);
  final after = delta.slice(end, delta.length);
  final transaction = editorState.transaction;
  transaction
    ..deleteNode(node)
    ..insertNodes(node.path.next, [
      if (before.isNotEmpty) paragraphNode(delta: before),
      if (previewType == LinkEmbedKeys.embed)
        linkEmbedNode(url: url)
      else
        linkPreviewNode(url: url),
      if (after.isNotEmpty) paragraphNode(delta: after),
    ]);
  await editorState.apply(transaction);
}

/// Return the one HTTP(S) link covering the entire selected text range.
/// Partial runs are supported; mixed links and unlinked text are rejected.
String? selectedExternalLink(Delta delta, int start, int end) {
  if (start < 0 || end <= start || end > delta.length) return null;
  var offset = 0;
  var covered = 0;
  String? target;
  for (final operation in delta) {
    final next = offset + operation.length;
    final left = start > offset ? start : offset;
    final right = end < next ? end : next;
    if (left < right) {
      if (operation is! TextInsert) return null;
      final href = operation.attributes?.href;
      final uri = href == null ? null :
          parseNotionMediaUrl(href, allowMissingScheme: true);
      if (uri == null) return null;
      final normalized = uri.toString();
      if (target != null && target != normalized) return null;
      target = normalized;
      covered += right - left;
    }
    offset = next;
  }
  return covered == end - start ? target : null;
}

Future<void> convertUrlToMention(
  EditorState editorState,
  Selection selection,
) async {
  if (editorState.isDisposed || !editorState.editable ||
      !selection.isSingle || selection.isCollapsed ||
      editorState.selection != selection) {
    return;
  }
  final node = editorState.getNodeAtPath(selection.end.path);
  final delta = node?.delta;
  if (node == null || delta == null) return;
  final url = selectedExternalLink(delta, selection.startIndex, selection.endIndex);
  if (url == null) return;
  final transaction = editorState.transaction;
  transaction.replaceText(
    node,
    selection.startIndex,
    selection.length,
    MentionBlockKeys.mentionChar,
    attributes: {
      MentionBlockKeys.mention: {
        MentionBlockKeys.type: MentionType.externalLink.name,
        MentionBlockKeys.url: url,
      },
    },
  );
  transaction.afterSelection = Selection.collapsed(Position(
    path: node.path,
    offset: selection.startIndex + MentionBlockKeys.mentionChar.length,
  ),);
  await editorState.apply(transaction);
}

Future<void> convertLinkBlockToOtherLinkBlock(
  EditorState editorState,
  Node node,
  String toType, {
  String? url,
}) async {
  final current = _currentLinkPreview(editorState, node);
  if (current == null) return;
  final nodeType = current.type;
  if (nodeType != LinkPreviewBlockKeys.type ||
      (nodeType == toType && url == null)) {
    return;
  }
  final insertedNode = <Node>[];

  final rawUrl = url ?? current.attributes[LinkPreviewBlockKeys.url];
  if (rawUrl is! String) return;
  final target = parseNotionMediaUrl(rawUrl, allowMissingScheme: true);
  if (target == null) return;
  final afterUrl = target.toString();
  if (nodeType == toType) {
    if (current.attributes[LinkPreviewBlockKeys.url] == afterUrl) return;
    await editorState.apply(editorState.transaction
      ..updateNode(current, {LinkPreviewBlockKeys.url: afterUrl}),);
    return;
  }
  final previewType = node.attributes[LinkEmbedKeys.previewType];
  Node afterNode = node.copyWith(
    type: toType,
    attributes: {
      LinkPreviewBlockKeys.url: afterUrl,
      LinkEmbedKeys.previewType: previewType,
      blockComponentBackgroundColor:
          node.attributes[blockComponentBackgroundColor],
      blockComponentTextDirection: node.attributes[blockComponentTextDirection],
      blockComponentDelta: (node.delta ?? Delta()).toJson(),
    },
  );
  afterNode = afterNode.copyWith(children: []);
  insertedNode.add(afterNode);
  insertedNode.addAll(node.children.map((e) => e.deepCopy()));
  final transaction = editorState.transaction;
  transaction.insertNodes(
    node.path,
    insertedNode,
  );
  transaction.deleteNodes([node]);
  await editorState.apply(transaction);
}
