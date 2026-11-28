/// Normalize Persian and Arabic spelling variants for matching only.
/// Never use this value to compute document offsets or modify editor text.
String normalizeSlashSearch(String value) {
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  var result = value.toLowerCase()
      .replaceAll('ي', 'ی')
      .replaceAll('ى', 'ی')
      .replaceAll('ك', 'ک');
  for (var i = 0; i < 10; i++) {
    result = result
        .replaceAll(persianDigits[i], '$i')
        .replaceAll(arabicDigits[i], '$i');
  }
  return result.replaceAll(
    RegExp(r'[\s\u200c\u200d\u0640\u064b-\u065f\u0670]'),
    '',
  );
}

bool matchesSlashSearch(String query, Iterable<String> labels) {
  final normalized = normalizeSlashSearch(query);
  return normalized.isEmpty ||
      labels.any((label) => normalizeSlashSearch(label).contains(normalized));
}
