enum SnapshotDiffKind { unchanged, added, removed }

class SnapshotDiffLine {
  const SnapshotDiffLine(this.kind, this.text);

  final SnapshotDiffKind kind;
  final String text;
}

/// A bounded line diff for the deliberately small, plain-text snapshot preview.
/// Returns null when the input exceeds the UI's predictable work limit.
List<SnapshotDiffLine>? diffSnapshotText(String older, String newer) {
  final oldLines = older.split('\n');
  final newLines = newer.split('\n');
  const maxLines = 256;
  if (oldLines.length > maxLines || newLines.length > maxLines) {
    return null;
  }

  final lcs = List.generate(
    oldLines.length + 1,
    (_) => List<int>.filled(newLines.length + 1, 0),
  );

  for (var oldIndex = oldLines.length - 1; oldIndex >= 0; oldIndex--) {
    for (var newIndex = newLines.length - 1; newIndex >= 0; newIndex--) {
      lcs[oldIndex][newIndex] = oldLines[oldIndex] == newLines[newIndex]
          ? 1 + lcs[oldIndex + 1][newIndex + 1]
          : lcs[oldIndex + 1][newIndex] > lcs[oldIndex][newIndex + 1]
              ? lcs[oldIndex + 1][newIndex]
              : lcs[oldIndex][newIndex + 1];
    }
  }

  final result = <SnapshotDiffLine>[];
  var oldIndex = 0;
  var newIndex = 0;
  while (oldIndex < oldLines.length && newIndex < newLines.length) {
    if (oldLines[oldIndex] == newLines[newIndex]) {
      result.add(SnapshotDiffLine(
        SnapshotDiffKind.unchanged,
        oldLines[oldIndex],
      ),);
      oldIndex++;
      newIndex++;
    } else if (lcs[oldIndex][newIndex + 1] >=
        lcs[oldIndex + 1][newIndex]) {
      result.add(SnapshotDiffLine(
        SnapshotDiffKind.added,
        newLines[newIndex],
      ),);
      newIndex++;
    } else {
      result.add(SnapshotDiffLine(
        SnapshotDiffKind.removed,
        oldLines[oldIndex],
      ),);
      oldIndex++;
    }
  }
  while (oldIndex < oldLines.length) {
    result.add(SnapshotDiffLine(
      SnapshotDiffKind.removed,
      oldLines[oldIndex++],
    ),);
  }
  while (newIndex < newLines.length) {
    result.add(SnapshotDiffLine(
      SnapshotDiffKind.added,
      newLines[newIndex++],
    ),);
  }
  return result;
}
