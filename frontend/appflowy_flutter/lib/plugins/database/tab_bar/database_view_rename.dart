import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/plugins/database/application/tab_bar_bloc.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/presentation/widgets/dialog_v2.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:toastification/toastification.dart';

import 'database_view_clipboard.dart';
import 'database_view_rename_policy.dart';

bool showDatabaseViewRename(BuildContext context) {
  final scope = context.read<DatabaseViewClipboardScope?>();
  final access = context.watch<PageAccessLevelBloc?>()?.state;
  final workspace = context.watch<UserWorkspaceBloc?>()?.state;
  return scope?.standalone == true &&
      workspace?.currentWorkspace?.workspaceId.isNotEmpty == true &&
      access?.isEditable == true &&
      access?.isLoadingLockStatus == false;
}

Future<void> renameSelectedDatabaseView(BuildContext context, String id) async {
  final scope = context.read<DatabaseViewClipboardScope?>();
  final access = context.read<PageAccessLevelBloc?>();
  final tabs = context.read<DatabaseTabBarBloc?>();
  final workspaces = context.read<UserWorkspaceBloc?>();
  if (scope?.standalone != true ||
      access == null ||
      tabs == null ||
      workspaces == null) {
    return;
  }
  final account = workspaces.state.userProfile.id;
  final workspace = workspaces.state.currentWorkspace?.workspaceId;
  final parentId = tabs.state.parentView.id;
  if (workspace == null ||
      workspace.isEmpty ||
      account.toString() == '0' ||
      id.isEmpty ||
      id == parentId) {
    return;
  }

  bool stillCurrent() {
    if (!context.mounted ||
        tabs.isClosed ||
        access.isClosed ||
        workspaces.isClosed ||
        workspaces.state.userProfile.id != account ||
        workspaces.state.currentWorkspace?.workspaceId != workspace ||
        !access.state.isEditable ||
        access.state.isLoadingLockStatus) {
      return false;
    }
    final state = tabs.state;
    final index = state.selectedIndex;

    return state.parentView.id == parentId &&
        !state.parentView.isLocked &&
        index >= 0 &&
        index < state.tabBars.length &&
        state.tabBars[index].viewId == id &&
        !state.tabBars[index].view.isLocked;
  }

  final operation = DatabaseViewRename(
    viewId: id,
    stillCurrent: stillCurrent,
    readCurrent: () async {
      final activeWorkspace = await UserBackendService.getCurrentWorkspace();
      if (!activeWorkspace.fold((value) => value.id == workspace, (_) => false) ||
          !stillCurrent() ||
          !await canWriteView(id) ||
          !stillCurrent()) {
        return null;
      }
      final result = await ViewBackendService.getChildViews(viewId: parentId);
      if (result.isFailure) return null;
      final view = result.getOrThrow().firstWhereOrNull((view) => view.id == id);

      return view == null
          ? null
          : (id: view.id, name: view.name, locked: view.isLocked);
    },
    writeName: (name) async {
      final result = await ViewBackendService.updateView(viewId: id, name: name);
      return result.isSuccess;
    },
  );

  void error(String key) => showToastNotification(
        message: key.tr(),
        type: ToastificationType.error,
      );

  final original = await operation.prepare();
  if (!stillCurrent() || !context.mounted) return;
  if (original == null) {
    error('databaseViewRename.unavailable');
    return;
  }
  final input = await showAFTextFieldDialog(
    context: context,
    title: 'databaseViewRename.title'.tr(),
    hintText: 'databaseViewRename.name'.tr(),
    initialValue: original.name,
  );
  if (input == null || !stillCurrent()) return;

  final result = await operation.save(original, input);
  if (!stillCurrent()) return;
  if (result == DatabaseViewRenameResult.conflict) {
    error('databaseViewRename.changed');
  } else if (result == DatabaseViewRenameResult.unavailable) {
    error('databaseViewRename.unavailable');
  }
}
