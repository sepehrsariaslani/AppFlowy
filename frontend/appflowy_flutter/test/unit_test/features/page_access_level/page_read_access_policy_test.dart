import 'package:appflowy/features/page_access_level/data/repositories/page_read_access_policy.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_state.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart'
    hide AFRolePB;
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('page section stays unknown until the backend confirms it', () {
    final state = PageAccessLevelState.initial(ViewPB(id: 'page'));

    expect(state.sectionType, SharedSectionType.unknown);
    expect(state.isPublic, isFalse);
  });

  group('page read access policy', () {
    test('owner and member can read a public page', () {
      for (final role in [AFRolePB.Owner, AFRolePB.Member]) {
        expect(
          canReadPageFromSectionSnapshot(
            pageExists: true,
            isLocalUser: false,
            isLocalWorkspace: false,
            isPageCreator: false,
            workspaceRole: role,
            sectionType: SharedSectionType.public,
          ),
          isTrue,
          reason: '$role can read a public workspace page',
        );
      }
    });

    test('guest can read only a page in the fresh shared section', () {
      expect(
        canReadPageFromSectionSnapshot(
          pageExists: true,
          isLocalUser: false,
          isLocalWorkspace: false,
          isPageCreator: false,
          workspaceRole: AFRolePB.Guest,
          sectionType: SharedSectionType.shared,
        ),
        isTrue,
      );
      expect(
        canReadPageFromSectionSnapshot(
          pageExists: true,
          isLocalUser: false,
          isLocalWorkspace: true,
          isPageCreator: false,
          workspaceRole: AFRolePB.Guest,
          sectionType: SharedSectionType.private,
        ),
        isTrue,
      );
      expect(
        canReadPageFromSectionSnapshot(
          pageExists: true,
          isLocalUser: false,
          isLocalWorkspace: false,
          isPageCreator: false,
          workspaceRole: AFRolePB.Guest,
          sectionType: SharedSectionType.public,
        ),
        isFalse,
      );
      expect(
        canReadPageFromSectionSnapshot(
          pageExists: true,
          isLocalUser: false,
          isLocalWorkspace: false,
          isPageCreator: false,
          workspaceRole: AFRolePB.Member,
          sectionType: SharedSectionType.unknown,
        ),
        isFalse,
      );
    });

    test('local access and page ownership remain valid', () {
      expect(
        canReadPageFromSectionSnapshot(
          pageExists: true,
          isLocalUser: true,
          isLocalWorkspace: false,
          isPageCreator: false,
          workspaceRole: AFRolePB.Guest,
          sectionType: SharedSectionType.private,
        ),
        isTrue,
      );
      expect(
        canReadPageFromSectionSnapshot(
          pageExists: true,
          isLocalUser: false,
          isLocalWorkspace: false,
          isPageCreator: true,
          workspaceRole: AFRolePB.Guest,
          sectionType: null,
        ),
        isTrue,
      );
      expect(
        canReadPageFromSectionSnapshot(
          pageExists: false,
          isLocalUser: true,
          isLocalWorkspace: false,
          isPageCreator: false,
          workspaceRole: AFRolePB.Member,
          sectionType: SharedSectionType.private,
        ),
        isFalse,
      );
    });

    test('a child inherits the fresh shared root access level', () {
      final response = [
        SharedViewPB(
          view: ViewPB(
            id: 'shared-root',
            childViews: [
              ViewPB(
                id: 'nested-page',
                childViews: [ViewPB(id: 'deep-page')],
              ),
            ],
          ),
          accessLevel: AFAccessLevelPB.ReadAndWrite,
        ),
      ];

      expect(
        sharedAccessLevelForPage(response, 'deep-page'),
        ShareAccessLevel.readAndWrite,
      );
    });

    test('a direct share takes precedence over an inherited root', () {
      final response = [
        SharedViewPB(
          view: ViewPB(
            id: 'shared-root',
            childViews: [ViewPB(id: 'nested-page')],
          ),
          accessLevel: AFAccessLevelPB.FullAccess,
        ),
        SharedViewPB(
          view: ViewPB(id: 'nested-page'),
          accessLevel: AFAccessLevelPB.ReadOnly,
        ),
      ];

      expect(
        sharedAccessLevelForPage(response, 'nested-page'),
        ShareAccessLevel.readOnly,
      );
    });

    test('revocation and lookup errors do not grant cached access', () {
      expect(
        sharedAccessLevelForPage(const <SharedViewPB>[], 'revoked-page'),
        isNull,
      );
      expect(
        canReadPageFromSectionSnapshot(
          pageExists: true,
          isLocalUser: false,
          isLocalWorkspace: false,
          isPageCreator: false,
          workspaceRole: AFRolePB.Guest,
          sectionType: SharedSectionType.private,
        ),
        isFalse,
      );
      expect(
        canReadPageFromSectionSnapshot(
          pageExists: true,
          isLocalUser: false,
          isLocalWorkspace: false,
          isPageCreator: false,
          workspaceRole: AFRolePB.Member,
          sectionType: null,
        ),
        isFalse,
      );
    });
  });
}
