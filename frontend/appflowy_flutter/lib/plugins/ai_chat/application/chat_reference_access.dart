import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/protobuf.dart';

/// The backend's shared-user response can be cached and is not proof of a
/// current server grant. Do not treat a missing entry as read access here.
Future<ViewPB?> readableChatReference(String viewId) async {
  try {
    final access = RustPageAccessLevelRepositoryImpl();
    if (!await access.canReadPage(viewId)) return null;
    final view = (await ViewBackendService.getView(viewId)).toNullable();
    if (view == null || !await access.canReadPage(viewId)) return null;
    return view;
  } catch (_) {
    return null;
  }
}
