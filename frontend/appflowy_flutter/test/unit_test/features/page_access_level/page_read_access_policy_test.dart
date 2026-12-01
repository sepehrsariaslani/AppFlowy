import 'package:appflowy/features/page_access_level/data/repositories/page_read_access_policy.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('local workspace evidence remains sufficient for local reads', () {
    expect(
      PageReadAccessPolicy.allows(PageReadAccessEvidence.localWorkspace),
      isTrue,
    );
  });

  test('verified effective server ACL is the only Cloud grant evidence', () {
    expect(
      PageReadAccessPolicy.allows(
        PageReadAccessEvidence.verifiedEffectiveServerAuthorization,
      ),
      isTrue,
    );
  });

  final cloudSnapshots = <PageReadAccessEvidence, String>{
    PageReadAccessEvidence.cachedCloudOwner:
        'cached owner metadata does not prove current workspace access',
    PageReadAccessEvidence.cachedCloudPublicSection:
        'a cached public section does not prove current effective ACL',
    PageReadAccessEvidence.cachedCloudMemberShare:
        'a member share snapshot can be stale after revoke',
    PageReadAccessEvidence.cachedCloudGuestShare:
        'a guest share snapshot can be stale after revoke',
    PageReadAccessEvidence.inheritedShareSnapshot:
        'a child snapshot does not prove inherited authorization',
    PageReadAccessEvidence.revokedShareCache:
        'a revoked share left in cache must not authorize',
    PageReadAccessEvidence.offline:
        'offline Cloud access has no current authorization evidence',
    PageReadAccessEvidence.lookupFailure:
        'a failed ACL lookup must not authorize',
    PageReadAccessEvidence.noCurrentServerAuthorization:
        'unsupported server ACL API must fail closed',
  };

  for (final entry in cloudSnapshots.entries) {
    test(entry.value, () {
      expect(PageReadAccessPolicy.allows(entry.key), isFalse);
    });
  }
}
