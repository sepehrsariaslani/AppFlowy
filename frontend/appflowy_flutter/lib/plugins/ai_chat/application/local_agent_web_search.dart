/// Provider-supplied citations, never links inferred from model prose.
class LocalAgentWebCitation {
  const LocalAgentWebCitation({required this.url, required this.title,
    required this.start, required this.end,});
  final Uri url;
  final String title;
  /// UTF-16 offsets for use with Dart substring, converted from code points.
  final int start, end;
}

class LocalAgentWebAnswer {
  LocalAgentWebAnswer(this.text, List<LocalAgentWebCitation> citations)
      : citations = List.unmodifiable(citations);
  final String text;
  final List<LocalAgentWebCitation> citations;
}

Uri? localAgentCitationUrl(String value) {
  if (value.length > 4096 || value.contains(RegExp(r'[\s\x00-\x1f\x7f]'))) return null;
  final uri = Uri.tryParse(value);
  if (uri == null || (uri.scheme != 'https' && uri.scheme != 'http') ||
      uri.host.isEmpty || uri.userInfo.isNotEmpty) {
    return null;
  }
  return uri;
}

/// Host-only filters. No URLs, wildcard, query, port, local names or IPs.
bool validLocalAgentSearchDomains(List<String> domains) =>
    domains.length <= 10 && domains.toSet().length == domains.length &&
    domains.every((domain) {
      final labels = domain.split('.');
      return domain.length <= 253 && domain == domain.toLowerCase() &&
          labels.length >= 2 && RegExp(r'^[a-z]{2,63}$').hasMatch(labels.last) &&
          !['local', 'localhost', 'internal', 'test', 'invalid', 'example'].contains(labels.last) &&
          labels.every((label) => label.length <= 63 &&
              RegExp(r'^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$').hasMatch(label),);
    });

List<String> parseLocalAgentSearchDomains(String input) {
  if (input.trim().isEmpty) return const [];
  final domains = input.split(',').map((part) => part.trim().toLowerCase()).toList();
  if (!validLocalAgentSearchDomains(domains)) {
    throw const FormatException('Invalid search domains');
  }
  return List.unmodifiable(domains);
}

bool _matchesDomain(Uri url, List<String> domains) => domains.isEmpty ||
    domains.any((domain) => url.host == domain || url.host.endsWith('.$domain'));

/// A public research response is only shown as sourced when the provider
/// actually returned a completed search and at least one valid annotation.
/// Invalid annotation ranges fail closed, not as invented citations.
LocalAgentWebAnswer parseLocalAgentWebAnswer(Map<String, dynamic> response, {
  List<String> allowedDomains = const [],
}) {
  if (!validLocalAgentSearchDomains(allowedDomains)) {
    throw const FormatException('Invalid search domains');
  }
  final output = response['output'];
  if (response['status'] != 'completed' || output is! List) {
    throw const FormatException('Incomplete web response');
  }
  var searched = false;
  final chunks = <String>[];
  final citations = <LocalAgentWebCitation>[];
  var offset = 0;
  for (final item in output) {
    if (item is! Map) throw const FormatException('Invalid output');
    if (item['type'] == 'web_search_call' && item['status'] == 'completed') {
      searched = true;
    }
    if (item['type'] != 'message' || item['role'] != 'assistant') continue;
    final content = item['content'];
    if (content is! List) throw const FormatException('Invalid message');
    for (final part in content) {
      if (part is! Map || part['type'] != 'output_text') continue;
      final text = part['text'];
      final annotations = part['annotations'];
      if (text is! String || annotations is! List) {
        throw const FormatException('Invalid search text');
      }
      if (chunks.isNotEmpty) offset++;
      final boundaries = <int>[0];
      for (final rune in text.runes) {
        boundaries.add(boundaries.last + (rune > 0xffff ? 2 : 1));
      }
      for (final annotation in annotations) {
        if (annotation is! Map || annotation['type'] != 'url_citation') continue;
        final rawUrl = annotation['url'];
        final title = annotation['title'];
        final start = annotation['start_index'];
        final end = annotation['end_index'];
        final url = rawUrl is String ? localAgentCitationUrl(rawUrl) : null;
        if (url == null || !_matchesDomain(url, allowedDomains) ||
            title is! String || title.length > 1000 ||
            start is! int || end is! int || start < 0 || end <= start ||
            end >= boundaries.length || citations.length >= 100) {
          throw const FormatException('Invalid search citation');
        }
        citations.add(LocalAgentWebCitation(url: url, title: title,
          start: offset + boundaries[start], end: offset + boundaries[end],),);
      }
      chunks.add(text);
      offset += text.length;
      if (offset > 30000) throw const FormatException('Web response too large');
    }
  }
  final text = chunks.join('\n');
  if (!searched || text.trim().isEmpty || citations.isEmpty) {
    throw const FormatException('Missing web search evidence');
  }
  citations.sort((a, b) => a.end.compareTo(b.end));
  return LocalAgentWebAnswer(text, citations);
}

/// Preserve the citation numbers and destination URLs when the user explicitly
/// copies a reviewed response. This does not fetch or persist any source.
String exportLocalAgentWebAnswer(LocalAgentWebAnswer answer, {
  required String sourcesLabel,
}) {
  final buffer = StringBuffer();
  var cursor = 0;
  for (var index = 0; index < answer.citations.length; index++) {
    final citation = answer.citations[index];
    if (citation.end < cursor || citation.end > answer.text.length) {
      throw const FormatException('Invalid citation range');
    }
    buffer.write(answer.text.substring(cursor, citation.end));
    buffer.write(' [${index + 1}]');
    cursor = citation.end;
  }
  buffer.write(answer.text.substring(cursor));
  buffer.write('\n\n$sourcesLabel\n');
  for (var index = 0; index < answer.citations.length; index++) {
    final citation = answer.citations[index];
    // The full URL is authoritative; titles are untrusted metadata.
    buffer.writeln('[${index + 1}] ${citation.url}');
  }
  return buffer.toString();
}
