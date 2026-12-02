/// Encodes links that stay inside a single local AppFlowy workspace.
///
/// These links are intended for copy/paste within AppFlowy. They are not
/// operating-system deep links and cannot be opened by a browser or another
/// device.
/// A synced-block link additionally asks paste to create a Local-only mirror
/// reference to its page/block identity.
class LocalBlockLink {
  const LocalBlockLink({
    required this.workspaceId,
    required this.pageId,
    this.blockId,
    this.isSyncedBlock = false,
  });

  static const scheme = 'appflowy-local';

  final String workspaceId;
  final String pageId;
  final String? blockId;
  final bool isSyncedBlock;

  static String build({
    required String workspaceId,
    required String pageId,
    String? blockId,
    bool isSyncedBlock = false,
  }) {
    if (workspaceId.isEmpty || pageId.isEmpty) {
      throw ArgumentError('Workspace and page IDs are required.');
    }
    if (isSyncedBlock && (blockId == null || blockId.isEmpty)) {
      throw ArgumentError('A block ID is required for a synced block link.');
    }

    final path = [
        'workspace',
        workspaceId,
        'page',
        pageId,
      ].map(Uri.encodeComponent).join('/');
    final queryParameters = {
      if (blockId != null && blockId.isNotEmpty) 'blockId': blockId,
      if (isSyncedBlock) 'sync': '1',
    };

    return Uri(
      scheme: scheme,
      path: '/$path',
      queryParameters: queryParameters.isEmpty ? null : queryParameters,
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

    if (query.keys.any((key) => key != 'blockId' && key != 'sync') ||
        (query['blockId']?.length ?? 0) > 1 ||
        (query['sync']?.length ?? 0) > 1) {
      return null;
    }

    final blockId = query['blockId']?.first;
    final syncMode = query['sync']?.first;
    if (blockId != null && blockId.isEmpty) return null;
    if (syncMode != null && syncMode != '1') return null;
    if (syncMode == '1' && blockId == null) return null;

    return LocalBlockLink(
      workspaceId: segments[1],
      pageId: segments[3],
      blockId: blockId,
      isSyncedBlock: syncMode == '1',
    );
  }
}
