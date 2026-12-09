import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/forms/form_standalone_metadata.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';

/// Linked forms cannot safely interpret computed backing properties defined
/// in another view. Keep this initial implementation restricted until there
/// is a database-wide computed-property registry.
Future<bool> canUseLinkedFormSource(String sourceId, {required bool write}) async {
  try {
    if (!await RustPageAccessLevelRepositoryImpl().canReadPage(sourceId) ||
        (write && !await canWriteView(sourceId))) {
      return false;
    }
    final result = await ViewBackendService.getView(sourceId);
    if (result.isFailure) return false;
    final source = result.getOrThrow();
    if (source.layout != ViewLayoutPB.Grid &&
        source.layout != ViewLayoutPB.Board &&
        source.layout != ViewLayoutPB.Calendar) {
      return false;
    }
    final metadata = ComputedFieldMetadata.readViewExtra(source.extra);
    return metadata.isReadable && metadata.definitions!.fieldIds.isEmpty;
  } catch (_) {
    return false;
  }
}

Future<bool> canUseFormSource(ViewPB view, {required bool write}) async {
  final sourceId = linkedFormSourceId(view);
  if (sourceId == null) return true;
  if (!await canUseLinkedFormSource(sourceId, write: write)) return false;
  try {
    final source = await DatabaseViewBackendService(viewId: sourceId).getDatabaseId();
    final own = await DatabaseViewBackendService(viewId: view.id).getDatabaseId();
    return !source.isFailure && !own.isFailure &&
        source.getOrThrow().isNotEmpty && source.getOrThrow() == own.getOrThrow();
  } catch (_) {
    return false;
  }
}
