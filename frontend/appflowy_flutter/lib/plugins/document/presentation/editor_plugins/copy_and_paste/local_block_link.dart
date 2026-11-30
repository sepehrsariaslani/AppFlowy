/// Encodes links that stay inside a single local AppFlowy workspace.
///
/// These links are intended for copy/paste within AppFlowy. They are not
/// operating-system deep links and cannot be opened by a browser or another
/// device.
class LocalBlockLink {
  const LocalBlockLink({
    required this.workspaceId,
    required this.pageId,
    this.blockId,
  });

  static const scheme = 'appflowy-local';

  final String workspaceId;
  final String pageId;
  final String? blockId;

  static String build({
    required String workspaceId,
    required String pageId,
    String? blockId,
  }) {
    if (workspaceId.isEmpty || pageId.isEmpty) {
      throw ArgumentError('Workspace and page IDs are required.');
    }

    final path = [
        'workspace',
        workspaceId,
        'page',
        pageId,
      ].map(Uri.encodeComponent).join('/');

    return Uri(
      scheme: scheme,
      path: '/$path',
      queryParameters:
          blockId == null || blockId.isEmpty ? null : {'blockId': blockId},
    ).toString();
  }

  static LocalBlockLink? tryParse(String value) {
    if (value.isEmpty || value.trim() != value) return null;

    final uri = Uri.tryParse(value);
    if (uri == null ||
        uri.scheme != scheme ||
        uri.hasAuthority ||
        uri.hasFragment) {
      return null;
    }

    // Uri.tryParse validates URI syntax but decoding percent-encoded path and
    // query components can still throw on malformed UTF-8 from the clipboard.
    // A bad link must fall through to ordinary paste instead of aborting it.
    final List<String> segments;
    final Map<String, List<String>> query;
    try {
      segments = uri.pathSegments;
      query = uri.queryParametersAll;
    } on FormatException {
      return null;
    }
    if (segments.length != 4 ||
        segments[0] != 'workspace' ||
        segments[1].isEmpty ||
        segments[2] != 'page' ||
        segments[3].isEmpty) {
      return null;
    }

    if (query.keys.any((key) => key != 'blockId') ||
        (query['blockId']?.length ?? 0) > 1) {
      return null;
    }

    final blockId = query['blockId']?.first;
    if (blockId != null && blockId.isEmpty) return null;

    return LocalBlockLink(
      workspaceId: segments[1],
      pageId: segments[3],
      blockId: blockId,
    );
  }
}
