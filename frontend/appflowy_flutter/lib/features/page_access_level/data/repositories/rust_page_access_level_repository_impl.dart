import 'package:appflowy/features/page_access_level/data/repositories/page_access_level_repository.dart';
import 'package:appflowy/features/page_access_level/data/repositories/page_read_access_policy.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/features/util/extensions.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-error/code.pbenum.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:appflowy_result/appflowy_result.dart';

class RustPageAccessLevelRepositoryImpl implements PageAccessLevelRepository {
  @override
  Future<FlowyResult<ViewPB, FlowyError>> getView(String pageId) async {
    final result = await ViewBackendService.getView(pageId);
    return result.fold(
      (view) {
        Log.debug('get view(${view.id}) success');
        return FlowyResult.success(view);
      },
      (error) {
        Log.error('failed to get view, error: $error');
        return FlowyResult.failure(error);
      },
    );
  }

  @override
  Future<FlowyResult<void, FlowyError>> lockView(String pageId) async {
    final result = await ViewBackendService.lockView(pageId);
    return result.fold(
      (_) {
        Log.debug('lock view($pageId) success');
        return FlowyResult.success(null);
      },
      (error) {
        Log.error('failed to lock view, error: $error');
        return FlowyResult.failure(error);
      },
    );
  }

  @override
  Future<FlowyResult<void, FlowyError>> unlockView(String pageId) async {
    final result = await ViewBackendService.unlockView(pageId);
    return result.fold(
      (_) {
        Log.debug('unlock view($pageId) success');
        return FlowyResult.success(null);
      },
      (error) {
        Log.error('failed to unlock view, error: $error');
        return FlowyResult.failure(error);
      },
    );
  }

  /// Cloud share lists and section types are currently read from local
  /// snapshots and refreshed asynchronously. They cannot authorize an
  /// operation after a revoke or while offline, so this method only returns a
  /// Cloud access level once the client has a fresh server authorization API.
  @override
  Future<FlowyResult<ShareAccessLevel, FlowyError>> getAccessLevel(
    String pageId, {
    bool failOnLookupError = false,
  }) async {
    final userResult = await UserBackendService.getCurrentUserProfile();
    final user = userResult.fold(
      (s) => s,
      (_) => null,
    );

    if (user == null) {
      return FlowyResult.failure(
        FlowyError(
          code: ErrorCode.Internal,
          msg: 'User not found',
        ),
      );
    }

    final isLocalWorkspace = user.userAuthType == AuthTypePB.Local ||
        user.workspaceType == WorkspaceTypePB.LocalW;
    if (PageReadAccessPolicy.allows(
      isLocalWorkspace
          ? PageReadAccessEvidence.localWorkspace
          : PageReadAccessEvidence.noCurrentServerAuthorization,
    )) {
      return FlowyResult.success(ShareAccessLevel.fullAccess);
    }

    Log.error(
      'Cloud access level is unavailable without current server ACL evidence '
      '(strict lookup: $failOnLookupError), page: $pageId',
    );
    return FlowyResult.failure(
      FlowyError(
        code: ErrorCode.NotSupportYet,
        msg: 'Current Cloud access cannot be verified from cached share data',
      ),
    );
  }

  /// Confirms that the current user has a path to read [pageId].
  ///
  /// Cloud ownership, public-section, direct-share, and inherited-share
  /// snapshots are not current authorization. Until a server ACL endpoint
  /// returns fresh evidence, Cloud access fails closed for this client guard.
  Future<bool> canReadPage(String pageId) async {
    try {
      final user =
          (await UserBackendService.getCurrentUserProfile()).toNullable();
      if (user == null) return false;

      final isLocalWorkspace = user.userAuthType == AuthTypePB.Local ||
          user.workspaceType == WorkspaceTypePB.LocalW;
      if (!isLocalWorkspace) {
        return PageReadAccessPolicy.allows(
          PageReadAccessEvidence.noCurrentServerAuthorization,
        );
      }

      if ((await getCurrentWorkspace()).isFailure) return false;
      final workspaceViews =
          (await ViewBackendService.getAllViews()).toNullable();
      if (workspaceViews == null ||
          !workspaceViews.items.any((view) => view.id == pageId)) {
        return false;
      }
      return PageReadAccessPolicy.allows(
        PageReadAccessEvidence.localWorkspace,
      );
    } catch (error) {
      Log.error('Failed to check page read access for $pageId: $error');
      return false;
    }
  }

  @override
  Future<FlowyResult<SharedSectionType, FlowyError>> getSectionType(
    String pageId,
  ) async {
    final request = ViewIdPB(value: pageId);
    final result = await FolderEventGetSharedViewSection(request).send();
    return result.fold(
      (success) {
        final sectionType = success.section.sharedSectionType;
        Log.debug('shared section type: $sectionType, in page: $pageId');
        return FlowyResult.success(sectionType);
      },
      (failure) {
        Log.error(
          'failed to get shared section type: $failure, in page: $pageId',
        );

        return FlowyResult.failure(failure);
      },
    );
  }

  @override
  Future<FlowyResult<UserWorkspacePB, FlowyError>> getCurrentWorkspace() async {
    final result = await UserBackendService.getCurrentWorkspace();
    final currentWorkspaceId = result.fold(
      (s) => s.id,
      (_) => null,
    );

    if (currentWorkspaceId == null) {
      return FlowyResult.failure(
        FlowyError(
          code: ErrorCode.Internal,
          msg: 'Current workspace not found',
        ),
      );
    }

    final workspaceResult = await UserBackendService.getWorkspaceById(
      currentWorkspaceId,
    );
    return workspaceResult;
  }
}
