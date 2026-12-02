/// Cloud workspaces require same-user results from the current Cloud lookups
/// for a direct shared root. Folder snapshots and inherited child visibility
/// are not ACLs; server-side freshness remains a separate contract.
enum PageReadPrincipal { localUser, localWorkspace, pageOwner, member, guest }

class PageReadAccessPolicy {
  const PageReadAccessPolicy._();

  static bool allows({
    required PageReadPrincipal principal,
    required bool hasCloudListedRoot,
    required bool currentLookupHasShareEntry,
  }) {
    switch (principal) {
      case PageReadPrincipal.localUser:
      case PageReadPrincipal.localWorkspace:
      case PageReadPrincipal.pageOwner:
        return true;
      case PageReadPrincipal.member:
      case PageReadPrincipal.guest:
        return hasCloudListedRoot && currentLookupHasShareEntry;
    }
  }
}
