/// Supported persisted view-reference block types in the feed reader.
///
/// Only explicit view_id attributes are accepted. Never interpret a URL,
/// parent_id or a block ID as a target view.
String? feedReferencedViewId(String blockType, Map<dynamic, dynamic> data) {
  if (!const {'sub_page', 'grid', 'board', 'calendar'}.contains(blockType)) {
    return null;
  }
  final id = data['view_id'];
  if (id is! String || id.isEmpty || id.length > 128 ||
      id.trim() != id || !RegExp(r'^[a-zA-Z0-9_-]+$').hasMatch(id)) {
    return null;
  }
  return id;
}
