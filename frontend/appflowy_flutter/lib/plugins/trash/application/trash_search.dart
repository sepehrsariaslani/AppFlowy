import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/trash.pb.dart';

/// Shared desktop/mobile filtering. Never changes the authoritative trash list.
class TrashSearch {
  static List<TrashPB> filter(
    Iterable<TrashPB> items,
    String query,
    String untitled,
  ) {
    if (PersianSearch.compact(query).isEmpty) return items.toList();
    return items.where((item) {
      final title = item.name.trim().isEmpty ? untitled : item.name;
      return PersianSearch.matches(title, query);
    }).toList();
  }
}
