import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/features/util/extensions.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart'
    hide AFRolePB;
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';

/// Evaluates a page against the current backend section result.
///
/// Callers must obtain [sectionType] through the fresh shared-view lookup;
/// cached share rows are not evidence of access.
bool canReadPageFromSectionSnapshot({
  required bool pageExists,
  required bool isLocalUser,
  required bool isLocalWorkspace,
  required bool isPageCreator,
  required AFRolePB workspaceRole,
  required SharedSectionType? sectionType,
}) {
  if (!pageExists) return false;
  if (isLocalUser || isLocalWorkspace || isPageCreator) return true;
  if (sectionType == SharedSectionType.shared) return true;
  return workspaceRole != AFRolePB.Guest &&
      sectionType == SharedSectionType.public;
}

/// Returns the effective access of a page under the freshly fetched shared
/// root that contains it. Descendants inherit the root's share level.
ShareAccessLevel? sharedAccessLevelForPage(
  Iterable<SharedViewPB> sharedViews,
  String pageId,
) {
  ShareAccessLevel? inheritedLevel;
  int? closestSharedRootDistance;
  for (final sharedView in sharedViews) {
    final distance = _distanceToPage(sharedView.view, pageId);
    if (distance != null &&
        (closestSharedRootDistance == null ||
            distance < closestSharedRootDistance)) {
      closestSharedRootDistance = distance;
      inheritedLevel = sharedView.accessLevel.shareAccessLevel;
    }
  }
  return inheritedLevel;
}

int? _distanceToPage(ViewPB root, String pageId) {
  var level = <ViewPB>[root];
  var distance = 0;
  final visited = <String>{};
  while (level.isNotEmpty) {
    final nextLevel = <ViewPB>[];
    for (final view in level) {
      if (!visited.add(view.id)) continue;
      if (view.id == pageId) return distance;
      nextLevel.addAll(view.childViews);
    }
    level = nextLevel;
    distance++;
  }
  return null;
}
