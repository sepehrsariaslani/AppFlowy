import 'package:appflowy/plugins/document/presentation/wiki_verification_metadata.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('canEditWikiVerification', () {
    test('allows an editable and unlocked local page', () {
      expect(
        canEditWikiVerification(
          workspaceType: WorkspaceTypePB.LocalW,
          isEditable: true,
          isLoadingLockStatus: false,
        ),
        isTrue,
      );
    });

    test('fails closed outside a known local workspace', () {
      for (final workspaceType in [null, WorkspaceTypePB.ServerW]) {
        expect(
          canEditWikiVerification(
            workspaceType: workspaceType,
            isEditable: true,
            isLoadingLockStatus: false,
          ),
          isFalse,
        );
      }
    });

    test(
      'fails closed when the page is read-only or lock status is pending',
      () {
        expect(
          canEditWikiVerification(
            workspaceType: WorkspaceTypePB.LocalW,
            isEditable: false,
            isLoadingLockStatus: false,
          ),
          isFalse,
        );
        expect(
          canEditWikiVerification(
            workspaceType: WorkspaceTypePB.LocalW,
            isEditable: true,
            isLoadingLockStatus: true,
          ),
          isFalse,
        );
      },
    );
  });
}
