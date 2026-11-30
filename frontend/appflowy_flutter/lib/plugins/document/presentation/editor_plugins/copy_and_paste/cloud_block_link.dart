import 'local_block_link.dart';

/// Parses only links produced for the configured AppFlowy web installation.
LocalBlockLink? parseCloudBlockLink(String value, String baseWebDomain) {
  if (value.trim() != value || baseWebDomain.isEmpty) return null;
  final baseValue =
      baseWebDomain.contains('://') ? baseWebDomain : 'https://$baseWebDomain';
  final base = Uri.tryParse(baseValue);
  final uri = Uri.tryParse(value);
  if (base == null ||
      uri == null ||
      !{'http', 'https'}.contains(base.scheme) ||
      !base.hasAuthority ||
      base.userInfo.isNotEmpty ||
      base.hasQuery ||
      base.hasFragment ||
      uri.userInfo.isNotEmpty ||
      uri.hasFragment ||
      uri.scheme != base.scheme ||
      uri.host != base.host ||
      uri.port != base.port) {
    return null;
  }

  try {
    final prefix = base.path.isEmpty ? <String>[] : base.pathSegments;
    final parts = uri.pathSegments;
    if (parts.length != prefix.length + 3 ||
        !prefix
            .asMap()
            .entries
            .every((entry) => parts[entry.key] == entry.value) ||
        parts[prefix.length] != 'app' ||
        parts[prefix.length + 1].isEmpty ||
        parts[prefix.length + 2].isEmpty) {
      return null;
    }
    final query = uri.queryParametersAll;
    if (query.keys.any((key) => key != 'blockId') ||
        (query['blockId']?.length ?? 0) > 1 ||
        (query['blockId']?.first.isEmpty ?? false)) {
      return null;
    }
    return LocalBlockLink(
      workspaceId: parts[prefix.length + 1],
      pageId: parts[prefix.length + 2],
      blockId: query['blockId']?.first,
    );
  } on FormatException {
    return null;
  }
}
