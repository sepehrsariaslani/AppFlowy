import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';

class BreadcrumbPath {
  static List<ViewPB> visible(List<ViewPB> ancestors, {
    required String? workspaceId, required bool guest,
  }) {
    final seen = <String>{};
    return ancestors.where((view) =>
        view.id.isNotEmpty && view.id != workspaceId &&
        view.parentViewId.isNotEmpty && (!guest || !view.isSpace) &&
        seen.add(view.id),).toList();
  }

  static List<int> hiddenIndices(int length, {required bool compact}) {
    if (length <= 1) return [];
    if (compact) return List.generate(length - 1, (i) => i);
    if (length <= 4) return [];
    return List.generate(length - 3, (i) => i + 1);
  }
}
