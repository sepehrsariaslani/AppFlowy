import 'package:appflowy/workspace/application/command_palette/persian_search.dart';

/// Rank local commands by localized label and aliases. Disabled entries remain
/// discoverable, but keyboard selection only visits runnable commands.
class PaletteCommandSearch {
  static int? rank(String label, Iterable<String> aliases, String query) {
    final needle = PersianSearch.compact(query);
    if (needle.isEmpty) return 0;
    int? best;
    for (final value in [label, ...aliases]) {
      if (!PersianSearch.matches(value, query)) continue;
      final rank = PersianSearch.rank(value, query);
      if (best == null || rank < best) best = rank;
    }
    return best;
  }

  static int? move(List<int> enabled, int? selected, int direction) {
    if (enabled.isEmpty) return null;
    final index = enabled.indexOf(selected ?? -1);
    if (index < 0) return direction < 0 ? enabled.last : enabled.first;
    return enabled[(index + direction).clamp(0, enabled.length - 1).toInt()];
  }
}
