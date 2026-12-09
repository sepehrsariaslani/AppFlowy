import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/plugins/database/application/tab_bar_bloc.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/clipboard_service.dart';
import 'package:appflowy/plugins/shared/share/constants.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:toastification/toastification.dart';

import 'database_view_clipboard_policy.dart';

/// Only installed standalone database headers provide this scope.
class DatabaseViewClipboardScope {
  const DatabaseViewClipboardScope({required this.standalone});
  final bool standalone;
}

bool showDatabaseViewCopyLink(BuildContext context) {
  final workspace = context.watch<UserWorkspaceBloc?>()?.state.currentWorkspace;
  return context.read<DatabaseViewClipboardScope?>()?.standalone == true &&
      workspace != null &&
      workspace.workspaceType != WorkspaceTypePB.LocalW &&
      context.watch<PageAccessLevelBloc?>()?.state.accessLevel ==
          ShareAccessLevel.fullAccess;
}

Future<void> copyDatabaseViewLink(BuildContext context, String viewId) async {
  final workspaces = context.read<UserWorkspaceBloc?>();
  final workspace = workspaces?.state.currentWorkspace;
  final tabBar = context.read<DatabaseTabBarBloc?>();
  final access = context.read<PageAccessLevelBloc?>();
  if (workspace == null ||
      workspace.workspaceType == WorkspaceTypePB.LocalW ||
      tabBar == null ||
      access == null) {
    return;
  }

  final workspaceId = workspace.workspaceId;
  final parentId = tabBar.state.parentView.id;
  bool stillCurrent() =>
      context.mounted &&
      !tabBar.isClosed &&
      !access.isClosed &&
      workspaces?.state.currentWorkspace?.workspaceId == workspaceId &&
      tabBar.state.parentView.id == parentId &&
      tabBar.state.tabBars.any((tab) => tab.viewId == viewId) &&
      access.state.accessLevel == ShareAccessLevel.fullAccess;

  var copied = false;
  try {
    if (stillCurrent()) {
      final repository = RustPageAccessLevelRepositoryImpl();
      if (await repository.canReadPage(viewId) && stillCurrent()) {
        final permission = await repository.getAccessLevel(viewId, failOnLookupError: true);
        final allowed = permission.fold((level) => level == ShareAccessLevel.fullAccess, (_) => false);
        final current = await UserBackendService.getCurrentWorkspace();
        final sameWorkspace = current.fold((value) => value.id == workspaceId, (_) => false);
        if (allowed && sameWorkspace && stillCurrent()) {
          final destination = validateDatabaseViewClipboardUrl(
            ShareConstants.buildShareUrl(workspaceId: workspaceId, viewId: viewId),
            workspaceId: workspaceId,
            viewId: viewId,
          );
          if (destination != null) {
            copied = await getIt<ClipboardService>().trySetData(
              ClipboardServiceData(plainText: destination),
            );
          }
        }
      }
    }
  } catch (_) {
    copied = false;
  }

  if (!context.mounted) return;
  if (copied) {
    showToastNotification(message: 'shareAction.copyLinkSuccess'.tr());
  } else {
    showToastNotification(
      message: 'shareAction.copyLinkFailed'.tr(),
      type: ToastificationType.error,
    );
  }
}
