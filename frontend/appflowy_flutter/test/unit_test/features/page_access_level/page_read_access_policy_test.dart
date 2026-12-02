import 'package:appflowy/features/page_access_level/data/repositories/page_read_access_policy.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('owner keeps access without a share entry', () {
    expect(
      PageReadAccessPolicy.allows(
        principal: PageReadPrincipal.pageOwner,
        hasCloudListedRoot: false,
        currentLookupHasShareEntry: false,
      ),
      isTrue,
    );
  });

  test('Local user and Local workspace keep local access', () {
    expect(
      PageReadAccessPolicy.allows(
        principal: PageReadPrincipal.localUser,
        hasCloudListedRoot: false,
        currentLookupHasShareEntry: false,
      ),
      isTrue,
    );
    expect(
      PageReadAccessPolicy.allows(
        principal: PageReadPrincipal.localWorkspace,
        hasCloudListedRoot: false,
        currentLookupHasShareEntry: false,
      ),
      isTrue,
    );
  });

  test('member with a direct share in current Cloud results is allowed', () {
    expect(
      PageReadAccessPolicy.allows(
        principal: PageReadPrincipal.member,
        hasCloudListedRoot: true,
        currentLookupHasShareEntry: true,
      ),
      isTrue,
    );
  });

  test('guest with a direct share in current Cloud results is allowed', () {
    expect(
      PageReadAccessPolicy.allows(
        principal: PageReadPrincipal.guest,
        hasCloudListedRoot: true,
        currentLookupHasShareEntry: true,
      ),
      isTrue,
    );
  });

  test('revocation removes access when current Cloud results omit the user', () {
    expect(
      PageReadAccessPolicy.allows(
        principal: PageReadPrincipal.member,
        hasCloudListedRoot: false,
        currentLookupHasShareEntry: false,
      ),
      isFalse,
    );
  });

  test('a nested child and an inherited entry do not prove direct access', () {
    expect(
      PageReadAccessPolicy.allows(
        principal: PageReadPrincipal.guest,
        hasCloudListedRoot: false,
        currentLookupHasShareEntry: true,
      ),
      isFalse,
    );
  });

  test('a stale cached entry cannot replace missing current lookup evidence', () {
    // Cached data is deliberately not an input to the read-access policy.
    expect(
      PageReadAccessPolicy.allows(
        principal: PageReadPrincipal.guest,
        hasCloudListedRoot: false,
        currentLookupHasShareEntry: false,
      ),
      isFalse,
    );
  });

  test('offline and lookup errors grant no access without current evidence', () {
    expect(
      PageReadAccessPolicy.allows(
        principal: PageReadPrincipal.member,
        hasCloudListedRoot: false,
        currentLookupHasShareEntry: false,
      ),
      isFalse,
    );
  });
}
