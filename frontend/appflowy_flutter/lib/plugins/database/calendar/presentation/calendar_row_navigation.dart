import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/mobile/presentation/database/card/card_detail/mobile_card_detail_screen.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/calendar/application/calendar_bloc.dart';
import 'package:appflowy/plugins/database/calendar/presentation/calendar_open_mode_settings.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/widgets/row/row_detail.dart';
import 'package:appflowy/plugins/database_document/database_document_plugin.dart';
import 'package:appflowy/startup/plugin/plugin.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/workspace/application/tabs/tabs_bloc.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:universal_platform/universal_platform.dart';

Future<ShareAccessLevel?> _accessLevel(String viewId) async {
  final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
    viewId,
    failOnLookupError: true,
  );
  return access.fold((level) => level, (_) => null);
}

bool _canWrite(ShareAccessLevel? level) =>
    level == ShareAccessLevel.fullAccess ||
    level == ShareAccessLevel.readAndWrite;

bool _canRead(ShareAccessLevel? level) => level != null;

Future<bool> _viewCanWrite(String viewId) async {
  return _canWrite(await _accessLevel(viewId));
}

void _showUnavailable(BuildContext context) {
  if (!context.mounted) return;
  ScaffoldMessenger.maybeOf(context)?.showSnackBar(
    SnackBar(content: Text('databaseFeed.unavailable'.tr())),
  );
}

/// Opens a calendar row using the current per-view preference. All editable
/// routes are bound to fresh view, row and document permissions.
Future<void> openCalendarRow({
  required BuildContext context,
  required DatabaseController databaseController,
  required RowMetaPB rowMeta,
}) async {
  try {
    final viewResult = await ViewBackendService.getView(
      databaseController.viewId,
    );
    final view = viewResult.fold((value) => value, (_) => null);
    final viewAccess = view == null ? null : await _accessLevel(view.id);
    if (!context.mounted) return;
    if (view == null || !_canRead(viewAccess)) {
      _showUnavailable(context);
      return;
    }

    final rowResult = await RowBackendService(
      viewId: databaseController.viewId,
    ).getRowMeta(rowMeta.id);
    final row = rowResult.fold((value) => value, (_) => null);
    if (!context.mounted) return;
    if (row == null || row.id != rowMeta.id ||
        row.documentId != rowMeta.documentId) {
      _showUnavailable(context);
      return;
    }

    final settings = CalendarViewSettings.fromExtra(view.extra);
    var mode = settings.openMode;

    // Mobile already has a full-screen row-detail route. Keep using it for
    // every open preference, including the desktop-only Full page setting.
    if (UniversalPlatform.isMobile) {
      await context.push(
        MobileRowDetailPage.routeName,
        extra: {
          MobileRowDetailPage.argRowId: row.id,
          MobileRowDetailPage.argDatabaseController: databaseController,
        },
      );
      return;
    }

    if (mode == DatabasePageOpenMode.fullPage &&
        !view.isLocked && _canWrite(viewAccess) &&
        row.documentId.isNotEmpty && !row.isDocumentEmpty) {
      final documentResult = await ViewBackendService.getView(row.documentId);
      final document = documentResult.fold((value) => value, (_) => null);
      final documentAccess = document == null
          ? null
          : await _accessLevel(row.documentId);
      final documentWritable = document != null && !document.isLocked &&
          _canWrite(documentAccess);
      // If the document is readable but not writable, keep the page in its
      // normal read-only row detail instead of denying access entirely.
      if (documentWritable) {
        final databaseResult = await DatabaseViewBackendService(
          viewId: databaseController.viewId,
        ).getDatabaseId();
        final databaseId = databaseResult.fold((value) => value, (_) => null);
        final freshViewResult = await ViewBackendService.getView(view.id);
        final freshView = freshViewResult.fold((value) => value, (_) => null);
        final freshRowResult = await RowBackendService(
          viewId: view.id,
        ).getRowMeta(row.id);
        final freshRow = freshRowResult.fold((value) => value, (_) => null);
        final freshDocumentResult = await ViewBackendService.getView(
          row.documentId,
        );
        final freshDocument = freshDocumentResult.fold(
          (value) => value,
          (_) => null,
        );
        if (!context.mounted) return;
        if (freshRow == null || freshRow.documentId != row.documentId) {
          _showUnavailable(context);
          return;
        }
        if (databaseId != null && freshView != null && !freshView.isLocked &&
            freshDocument != null && !freshDocument.isLocked &&
            await _viewCanWrite(view.id) &&
            await _viewCanWrite(row.documentId)) {
          if (!context.mounted) return;
          getIt<TabsBloc>().add(
            TabsEvent.openPlugin(
              plugin: DatabaseDocumentPlugin(
                data: DatabaseDocumentContext(
                  view: freshView,
                  databaseId: databaseId,
                  rowId: row.id,
                  documentId: row.documentId,
                ),
                pluginType: PluginType.databaseDocument,
              ),
              setLatest: false,
            ),
          );
          return;
        }
      }
      mode = DatabasePageOpenMode.center;
    }

    // A row without an existing document, or a read-only user, cannot be
    // routed to the editable database-document tab. Keep the existing row
    // detail/mobile route so read-only access still works.
    if (mode == DatabasePageOpenMode.fullPage) {
      mode = DatabasePageOpenMode.center;
    }

    if (!context.mounted) return;
    final workspaceBloc = context.read<UserWorkspaceBloc>();
    final profile = context.read<CalendarBloc>().userProfile;
    final rowController = RowController(
      rowMeta: row,
      viewId: databaseController.viewId,
      rowCache: databaseController.rowCache,
    );
    await FlowyOverlay.show(
      context: context,
      builder: (_) => BlocProvider.value(
        value: workspaceBloc,
        child: RowDetailPage(
          rowController: rowController,
          databaseController: databaseController,
          userProfile: profile,
          sidePeek: mode == DatabasePageOpenMode.side,
        ),
      ),
    );
  } catch (_) {
    if (!context.mounted) return;
    _showUnavailable(context);
  }
}
