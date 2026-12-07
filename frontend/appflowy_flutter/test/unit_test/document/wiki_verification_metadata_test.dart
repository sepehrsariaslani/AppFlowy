import 'package:appflowy/plugins/document/presentation/wiki_verification_metadata.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('wiki verification civil date', () {
    test('schedules refresh at the next civil midnight across year end', () {
      final now = DateTime(2026, 12, 31, 23, 59, 58);
      expect(WikiVerificationMetadata.untilNextCivilDay(now),
          const Duration(seconds: 2),);
      expect(WikiVerificationMetadata.untilNextCivilDay(DateTime(2027, 1, 1)),
          DateTime(2027, 1, 2).difference(DateTime(2027, 1, 1)),);
    });

    test('rejects normalized invalid dates and timestamp values', () {
      for (final raw in [
        '2026-02-29', '2026-02-30', '2026-13-01', '2026-00-01',
        '2026-12-00', '2026-12-3', '2026-12-03T00:00:00Z',
        '2026-12-03 ', '0000-01-01',
      ]) {
        expect(WikiVerificationMetadata.expirationDate({'verified_until': raw}),
            isNull, reason: raw,);
      }
    });

    test('accepts leap day and expires only after the civil day', () {
      final date = WikiVerificationMetadata.expirationDate(
        {'verified_until': '2028-02-29'},
      );
      expect(date, DateTime(2028, 2, 29));
      expect(WikiVerificationMetadata.isExpired(date!, now: DateTime(2028, 2, 29, 23, 59)), isFalse);
      expect(WikiVerificationMetadata.isExpired(date, now: DateTime(2028, 3, 1)), isTrue);
      expect(WikiVerificationMetadata.encodeDate(date), '2028-02-29');
    });
  });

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
