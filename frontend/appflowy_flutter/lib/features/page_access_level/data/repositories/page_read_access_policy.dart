/// Evidence that a local client may use before an operation that needs a
/// page-read decision. Cloud snapshots are not effective, fresh ACL proof.
enum PageReadAccessEvidence {
  localWorkspace,
  verifiedEffectiveServerAuthorization,
  cachedCloudOwner,
  cachedCloudPublicSection,
  cachedCloudMemberShare,
  cachedCloudGuestShare,
  inheritedShareSnapshot,
  revokedShareCache,
  offline,
  lookupFailure,
  noCurrentServerAuthorization,
}

class PageReadAccessPolicy {
  const PageReadAccessPolicy._();

  static bool allows(PageReadAccessEvidence evidence) =>
      evidence == PageReadAccessEvidence.localWorkspace ||
      evidence == PageReadAccessEvidence.verifiedEffectiveServerAuthorization;
}
