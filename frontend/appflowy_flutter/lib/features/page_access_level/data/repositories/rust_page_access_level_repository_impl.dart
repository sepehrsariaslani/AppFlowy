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
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart'
    hide AFRolePB;
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:collection/collection.dart';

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

  /// 1. local users have full access
  /// 2. local workspace users have full access
  /// 3. page creator has full access
  /// 4. owner and members in public page have full access
  /// 5. check the shared users list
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

    if (user.userAuthType == AuthTypePB.Local) {
      // Local user can always have full access.
      return FlowyResult.success(ShareAccessLevel.fullAccess);
    }

    if (user.workspaceType == WorkspaceTypePB.LocalW) {
      // Local workspace can always have full access.
      return FlowyResult.success(ShareAccessLevel.fullAccess);
    }

    // If the user is the creator of the page, they can always have full access.
    final viewResult = await getView(pageId);
    final view = viewResult.fold(
      (s) => s,
      (_) => null,
    );
    if (view?.createdBy == user.id) {
      return FlowyResult.success(ShareAccessLevel.fullAccess);
    }

    // If the page is public, the user can always have full access.
    final workspaceResult = await getCurrentWorkspace();
    final workspace = workspaceResult.fold(
      (s) => s,
      (_) => null,
    );
    if (workspace == null) {
      return FlowyResult.failure(
        FlowyError(
          code: ErrorCode.Internal,
          msg: 'Current workspace not found',
        ),
      );
    }

    final sectionTypeResult = await getSectionType(pageId);
    final sectionType = sectionTypeResult.fold(
      (s) => s,
      (_) => null,
    );
    if (sectionType == SharedSectionType.public &&
        workspace.role != AFRolePB.Guest) {
      return FlowyResult.success(ShareAccessLevel.fullAccess);
    }

    final email = user.email;

    final request = GetSharedUsersPayloadPB(
      viewId: pageId,
    );
    final result = await FolderEventGetSharedUsers(request).send();
    return result.fold(
      (success) {
        final accessLevel = success.items
                .firstWhereOrNull(
                  (item) => item.email == email,
                )
                ?.accessLevel
                .shareAccessLevel ??
            ShareAccessLevel.readOnly;

        Log.debug('current user access level: $accessLevel, in page: $pageId');

        return FlowyResult.success(accessLevel);
      },
      (failure) {
        Log.error(
          'failed to get user access level: $failure, in page: $pageId',
        );

        // Legacy screens preserve their read-only fallback. Feed can opt out
        // when permission lookup fails rather than continue showing cached data.
        if (failOnLookupError) return FlowyResult.failure(failure);
        return FlowyResult.success(ShareAccessLevel.readOnly);
      },
    );
  }

  /// Performs a client-side read guard for [pageId].
  ///
  /// Unlike [getAccessLevel], this does not treat the legacy read-only
  /// fallback for an unlisted user as proof of access. Lookup errors, public
  /// snapshot state, inherited children, and a missing direct share fail
  /// closed. Server authorization remains required when page data is read.
  Future<bool> canReadPage(String pageId) async {
    try {
      final user =
          (await UserBackendService.getCurrentUserProfile()).toNullable();
      if (user == null) return false;

      final workspace = (await getCurrentWorkspace()).toNullable();
      if (workspace == null) return false;
      final workspaceViews =
          (await ViewBackendService.getAllViews()).toNullable();
      if (workspaceViews == null ||
          !workspaceViews.items.any((view) => view.id == pageId)) {
        return false;
      }

      if (user.userAuthType == AuthTypePB.Local ||
          user.workspaceType == WorkspaceTypePB.LocalW) {
        return PageReadAccessPolicy.allows(
          principal: user.userAuthType == AuthTypePB.Local
              ? PageReadPrincipal.localUser
              : PageReadPrincipal.localWorkspace,
          hasCloudListedRoot: false,
          currentLookupHasShareEntry: false,
        );
      }

      final view = (await getView(pageId)).toNullable();
      if (view == null) return false;
      final isPageCreator = view.createdBy == user.id;
      if (isPageCreator) {
        return PageReadAccessPolicy.allows(
          principal: PageReadPrincipal.pageOwner,
          hasCloudListedRoot: false,
          currentLookupHasShareEntry: false,
        );
      }

      final sectionType = (await getSectionType(pageId)).toNullable();
      // Public/inherited snapshot status is not sufficient here. Cloud
      // workspaces must list a direct root in the current section lookup.
      if (sectionType != SharedSectionType.shared) return false;

      final sharedUsers = await FolderEventGetSharedUsers(
        GetSharedUsersPayloadPB(viewId: pageId),
      ).send();
      final userEmail = user.email.trim().toLowerCase();
      if (userEmail.isEmpty) return false;
      final currentLookupHasShareEntry = sharedUsers.fold(
        (result) => result.items.any(
          (sharedUser) =>
              sharedUser.email.trim().toLowerCase() == userEmail,
        ),
        (_) => false,
      );
      return PageReadAccessPolicy.allows(
        principal: workspace.role == AFRolePB.Guest
            ? PageReadPrincipal.guest
            : PageReadPrincipal.member,
        hasCloudListedRoot: true,
        currentLookupHasShareEntry: currentLookupHasShareEntry,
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
