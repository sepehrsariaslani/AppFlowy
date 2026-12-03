typedef _Scope = ({String userFolder, String userId, String workspaceId, String pageId, String blockId});

Future<String?> readSnapshot(_Scope scope) async => null;

Future<void> writeSnapshot(
  _Scope scope,
  String encoded,
  Future<bool> Function() canCommit,
) async {}
