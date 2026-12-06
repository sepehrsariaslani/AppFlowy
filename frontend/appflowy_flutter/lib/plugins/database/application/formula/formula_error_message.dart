/// Deterministic diagnostics for command-line Dart consumers without Flutter.
String formulaErrorMessage(
  String key, {
  Map<String, String> namedArgs = const {},
}) {
  if (namedArgs.isEmpty) return key;
  return '$key: ${namedArgs.entries.map((entry) => '${entry.key}=${entry.value}').join(', ')}';
}
