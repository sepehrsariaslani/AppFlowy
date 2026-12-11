import 'package:appflowy/workspace/application/view/page_archive.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';

/// Presentation-side validation. Backend authorization is still mandatory.
class MoveDestinationGuard {
  static bool valid(
    ViewPB expectedSource,
    ViewPB freshSource,
    ViewPB destination,
    Iterable<ViewPB> ancestors,
  ) {
    if (expectedSource.id.isEmpty ||
        freshSource.id != expectedSource.id ||
        freshSource.parentViewId != expectedSource.parentViewId ||
        freshSource.isLocked ||
        destination.id.isEmpty ||
        destination.id == freshSource.id ||
        destination.isLocked ||
        (!destination.isSpace && destination.layout != ViewLayoutPB.Document) ||
        PageArchiveIndex.archived(destination)) {
      return false;
    }
    return !ancestors.any((node) =>
        node.id == freshSource.id || PageArchiveIndex.archived(node),);
  }
}
