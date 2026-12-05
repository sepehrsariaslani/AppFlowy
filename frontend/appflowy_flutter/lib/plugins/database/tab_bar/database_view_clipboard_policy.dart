final _id = RegExp(r'^[a-zA-Z0-9_-]+$');

/// Validate the exact private app route. This never publishes a page.
String? validateDatabaseViewClipboardUrl(
  String url, {
  required String workspaceId,
  required String viewId,
}) {
  if (!_id.hasMatch(workspaceId) || !_id.hasMatch(viewId)) return null;
  final uri = Uri.tryParse(url);
  if (uri == null ||
      (uri.scheme != 'https' && uri.scheme != 'http') ||
      uri.host.isEmpty ||
      uri.userInfo.isNotEmpty ||
      uri.hasQuery ||
      uri.hasFragment) {
    return null;
  }
  final segments = uri.pathSegments;
  final n = segments.length;
  if (n < 3 ||
      segments[n - 3] != 'app' ||
      segments[n - 2] != workspaceId ||
      segments[n - 1] != viewId) {
    return null;
  }
  return uri.toString();
}
