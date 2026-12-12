/// Normalize only HTTP(S) media URLs. Do not remove ports, query or fragments.
Uri? parseNotionMediaUrl(String input, {bool allowMissingScheme = false}) {
  final text = input.trim();
  if (text.isEmpty || RegExp(r'\s').hasMatch(text)) return null;
  try {
    var uri = Uri.tryParse(text);
    if (uri == null) return null;
    if (!uri.hasScheme && allowMissingScheme) {
      if (text.startsWith('/') || text.startsWith('#')) return null;
      uri = Uri.tryParse('https://$text');
    }
    if (uri == null || !uri.hasAuthority || uri.host.isEmpty ||
        uri.userInfo.isNotEmpty ||
        (uri.scheme != 'http' && uri.scheme != 'https')) {
      return null;
    }
    return uri;
  } on FormatException {
    return null;
  }
}
