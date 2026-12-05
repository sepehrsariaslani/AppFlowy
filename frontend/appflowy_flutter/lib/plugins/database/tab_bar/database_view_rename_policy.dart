typedef DatabaseViewRenameSnapshot = ({String id, String name, bool locked});

enum DatabaseViewRenameResult { saved, unchanged, unavailable, conflict }

/// The dialog can't authorize a write. Revalidate after every async read.
class DatabaseViewRename {
  const DatabaseViewRename({
    required this.viewId,
    required this.stillCurrent,
    required this.readCurrent,
    required this.writeName,
  });

  final String viewId;
  final bool Function() stillCurrent;
  final Future<DatabaseViewRenameSnapshot?> Function() readCurrent;
  final Future<bool> Function(String name) writeName;

  Future<DatabaseViewRenameSnapshot?> prepare() async {
    if (viewId.isEmpty || !stillCurrent()) return null;
    try {
      final result = await readCurrent();
      if (!stillCurrent() ||
          result == null ||
          result.id != viewId ||
          result.locked) {
        return null;
      }
      return result;
    } catch (_) {
      return null;
    }
  }

  Future<DatabaseViewRenameResult> save(
    DatabaseViewRenameSnapshot original,
    String input,
  ) async {
    final name = input.trim();
    if (name.isEmpty || original.id != viewId || original.locked) {
      return DatabaseViewRenameResult.unavailable;
    }

    final latest = await prepare();
    if (latest == null || !stillCurrent()) {
      return DatabaseViewRenameResult.unavailable;
    }
    if (latest.name == name) return DatabaseViewRenameResult.unchanged;
    if (latest.name != original.name) return DatabaseViewRenameResult.conflict;
    try {
      return await writeName(name)
          ? DatabaseViewRenameResult.saved
          : DatabaseViewRenameResult.unavailable;
    } catch (_) {
      return DatabaseViewRenameResult.unavailable;
    }
  }
}
