import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';

/// Recheck the actual target view, not an ancestor page or stale UI state.
Future<bool> canWriteView(String viewId) async {
  try {
    final result = await ViewBackendService.getView(viewId);
    if (result.isFailure || result.getOrThrow().isLocked) return false;
    final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
      viewId, failOnLookupError: true,
    );
    return access.fold(
      (level) => level == ShareAccessLevel.fullAccess ||
          level == ShareAccessLevel.readAndWrite,
      (_) => false,
    );
  } catch (_) {
    return false;
  }
}
