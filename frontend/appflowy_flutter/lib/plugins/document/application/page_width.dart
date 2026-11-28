import 'dart:convert';

const pageFullWidthKey = 'appflowy_page_full_width';

/// Null means a legacy page without a per-page override.
bool? pageFullWidth(String extra) {
  try {
    final decoded = jsonDecode(extra);
    if (decoded is Map && decoded[pageFullWidthKey] is bool) {
      return decoded[pageFullWidthKey] as bool;
    }
  } catch (_) {
    // Invalid metadata is not interpreted as an explicit preference.
  }
  return null;
}

double resolvePageWidth(String extra, double legacyWidth, double readingWidth) =>
    switch (pageFullWidth(extra)) {
      true => double.infinity,
      false => readingWidth,
      null => legacyWidth,
    };

/// Inherited page width for embedded views, independent of renderer state.
class PageLayoutWidth {
  const PageLayoutWidth({required this.fullWidth});
  final bool fullWidth;
}
