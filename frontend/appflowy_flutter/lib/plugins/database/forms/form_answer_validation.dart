import 'package:string_validator/string_validator.dart' show isEmail;

enum FormTextAnswerKind { text, email, number, url }

/// Return localization keys so preview and runtime share the same validation.
String? validateFormTextAnswer(
  String value, {
  required bool required,
  required FormTextAnswerKind kind,
}) {
  final text = value.trim();
  if (text.isEmpty) {
    return required ? 'databaseForm.requiredError' : null;
  }
  switch (kind) {
    case FormTextAnswerKind.text:
      return null;
    case FormTextAnswerKind.email:
      return isEmail(text) ? null : 'databaseForm.invalidEmail';
    case FormTextAnswerKind.number:
      final number = num.tryParse(normalizeFormNumber(text));
      return hasValidFormNumberGrouping(text) &&
              number != null &&
              number.isFinite
          ? null
          : 'databaseForm.invalidNumber';
    case FormTextAnswerKind.url:
      return isValidFormUrl(text) ? null : 'databaseForm.invalidUrl';
  }
}

String? validateFormChoiceAnswer({
  required Set<String> selected,
  required Set<String> available,
  required bool required,
  int? maxSelections,
}) {
  if (required && selected.isEmpty) return 'databaseForm.requiredError';
  if (!available.containsAll(selected)) {
    return 'databaseForm.selectedOptionUnavailable';
  }
  if (maxSelections != null && selected.length > maxSelections) {
    return 'databaseForm.selectionLimitError';
  }
  return null;
}

bool isValidFormUrl(String value) {
  final trimmed = value.trim();
  if (trimmed.isEmpty || RegExp(r'\s').hasMatch(trimmed)) return false;

  final hasWebScheme = RegExp(r'^https?://', caseSensitive: false)
      .hasMatch(trimmed);
  final hasOtherScheme = RegExp(r'^[a-zA-Z][a-zA-Z0-9+.-]*:')
      .hasMatch(trimmed);
  final looksLikeHostAndPort =
      RegExp(r'^[^:/?#]+:\d+(?:[/?#]|$)').hasMatch(trimmed);
  if (hasOtherScheme && !hasWebScheme && !looksLikeHostAndPort) {
    return false;
  }

  final normalized = hasWebScheme ? trimmed : 'https://$trimmed';
  final uri = Uri.tryParse(normalized);
  return uri != null &&
      (uri.scheme == 'http' || uri.scheme == 'https') &&
      uri.hasAuthority &&
      uri.host.isNotEmpty;
}

String normalizeFormNumber(String value) {
  return value
      .replaceAllMapped(RegExp('[۰-۹٠-٩]'), (match) {
        final code = match.group(0)!.runes.single;
        final asciiDigit = code >= 0x06F0 ? code - 0x06F0 : code - 0x0660;
        return String.fromCharCode(0x30 + asciiDigit);
      })
      .replaceAll('٫', '.')
      .replaceAll('٬', '')
      .replaceAll(',', '');
}

bool hasValidFormNumberGrouping(String value) {
  final normalized = value
      .replaceAllMapped(RegExp('[۰-۹٠-٩]'), (match) {
        final code = match.group(0)!.runes.single;
        final asciiDigit = code >= 0x06F0 ? code - 0x06F0 : code - 0x0660;
        return String.fromCharCode(0x30 + asciiDigit);
      })
      .replaceAll('٫', '.');
  final decimalParts = normalized.split('.');
  if (decimalParts.length > 2) return false;

  final integerPart = decimalParts.first;
  final fractionPart = decimalParts.length == 2 ? decimalParts.last : '';
  if (fractionPart.contains(',') || fractionPart.contains('٬')) return false;

  final separators = {
    if (integerPart.contains(',')) ',',
    if (integerPart.contains('٬')) '٬',
  };
  if (separators.length > 1) return false;
  if (separators.isEmpty) return true;

  final unsignedInteger = integerPart.startsWith('+') ||
          integerPart.startsWith('-')
      ? integerPart.substring(1)
      : integerPart;
  final groups = unsignedInteger.split(separators.single);
  if (groups.first.isEmpty ||
      groups.first.length > 3 ||
      !RegExp(r'^\d+$').hasMatch(groups.first)) {
    return false;
  }
  return groups.skip(1).every(
        (group) => group.length == 3 && RegExp(r'^\d{3}$').hasMatch(group),
      );
}
