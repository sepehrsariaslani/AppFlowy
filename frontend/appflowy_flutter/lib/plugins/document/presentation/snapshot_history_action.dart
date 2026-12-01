import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/document/application/document_service.dart';
import 'package:appflowy/workspace/application/settings/appearance/appearance_cubit.dart';
import 'package:appflowy/workspace/application/settings/date_time/date_format_ext.dart';
import 'package:appflowy_backend/protobuf/flowy-document/entities.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/date_time.pbenum.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

/// A read-only list of the document's locally persisted snapshots.
class SnapshotHistoryAction extends StatelessWidget {
  const SnapshotHistoryAction({
    super.key,
    required this.documentId,
    required this.mutex,
  });

  final String documentId;
  final PopoverMutex mutex;

  @override
  Widget build(BuildContext context) {
    final label = LocaleKeys.versionHistory_title.tr();
    return Semantics(
      button: true,
      label: label,
      child: InkWell(
        borderRadius: BorderRadius.circular(6),
        onTap: () async {
          final appearance = context.read<AppearanceSettingsCubit>().state;
          final dialog = showDialog<void>(
            context: context,
            builder: (_) => _SnapshotHistoryDialog(
              documentId: documentId,
              dateFormat: appearance.dateFormat,
              timeFormat: appearance.timeFormat,
            ),
          );
          mutex.close();
          await dialog;
        },
        child: SizedBox(
          height: 44,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(
              children: [
                Icon(
                  Icons.history,
                  size: 16,
                  color: Theme.of(context).iconTheme.color,
                ),
                const SizedBox(width: 10),
                Expanded(child: Text(label)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _SnapshotHistoryDialog extends StatefulWidget {
  const _SnapshotHistoryDialog({
    required this.documentId,
    required this.dateFormat,
    required this.timeFormat,
  });

  final String documentId;
  final UserDateFormatPB dateFormat;
  final UserTimeFormatPB timeFormat;

  @override
  State<_SnapshotHistoryDialog> createState() => _SnapshotHistoryDialogState();
}

class _SnapshotHistoryDialogState extends State<_SnapshotHistoryDialog> {
  late final Future<FlowyResult<List<DocumentSnapshotMetaPB>, FlowyError>>
      snapshots = DocumentService().getDocumentSnapshotMetas(
    documentId: widget.documentId,
  );

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(LocaleKeys.versionHistory_title.tr()),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420, maxHeight: 360),
        child: FutureBuilder<
            FlowyResult<List<DocumentSnapshotMetaPB>, FlowyError>>(
          future: snapshots,
          builder: (context, state) {
            if (state.connectionState != ConnectionState.done) {
              return Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const CircularProgressIndicator.adaptive(),
                    const SizedBox(height: 12),
                    Text(LocaleKeys.versionHistory_loading.tr()),
                  ],
                ),
              );
            }

            final result = state.data;
            if (state.hasError || result == null) {
              return Center(child: Text(LocaleKeys.versionHistory_failed.tr()));
            }

            return result.fold(
              (items) => items.isEmpty
                  ? _snapshotContent(context, const [])
                  : _snapshotContent(context, items),
              (_) => Center(child: Text(LocaleKeys.versionHistory_failed.tr())),
            );
          },
        ),
      ),
      contentPadding: const EdgeInsets.fromLTRB(24, 16, 24, 12),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(LocaleKeys.versionHistory_close.tr()),
        ),
      ],
    );
  }

  Widget _snapshotContent(
    BuildContext context,
    List<DocumentSnapshotMetaPB> items,
  ) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (items.isEmpty)
          Center(child: Text(LocaleKeys.versionHistory_empty.tr()))
        else
          ListView.separated(
            shrinkWrap: true,
            padding: EdgeInsets.zero,
            itemCount: items.length,
            separatorBuilder: (_, __) => const Divider(height: 1),
            itemBuilder: (context, index) {
              final snapshot = items[index];
              final createdAt = DateTime.fromMillisecondsSinceEpoch(
                snapshot.createdAt.toInt() * 1000,
              ).toLocal();
              return ListTile(
                dense: true,
                leading: const Icon(Icons.history, size: 18),
                title: Text(
                  widget.dateFormat.formatDate(
                    createdAt,
                    true,
                    widget.timeFormat,
                  ),
                ),
                onTap: () => showDialog<void>(
                  context: context,
                  builder: (_) => _SnapshotPreviewDialog(
                    documentId: widget.documentId,
                    snapshotId: snapshot.snapshotId,
                  ),
                ),
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton(
                      tooltip: LocaleKeys.versionHistory_preview.tr(),
                      icon: const Icon(Icons.visibility_outlined),
                      onPressed: () => showDialog<void>(
                        context: context,
                        builder: (_) => _SnapshotPreviewDialog(
                          documentId: widget.documentId,
                          snapshotId: snapshot.snapshotId,
                        ),
                      ),
                    ),
                    if (index + 1 < items.length)
                      IconButton(
                        tooltip: LocaleKeys.versionHistory_compare.tr(),
                        icon: const Icon(Icons.compare_arrows_outlined),
                        onPressed: () {
                          final older = items[index + 1];
                          final olderCreatedAt = DateTime
                              .fromMillisecondsSinceEpoch(
                            older.createdAt.toInt() * 1000,
                          ).toLocal();
                          showDialog<void>(
                            context: context,
                            builder: (_) => _SnapshotComparisonDialog(
                              documentId: widget.documentId,
                              newerSnapshotId: snapshot.snapshotId,
                              olderSnapshotId: older.snapshotId,
                              newerCreatedAt: createdAt,
                              olderCreatedAt: olderCreatedAt,
                              dateFormat: widget.dateFormat,
                              timeFormat: widget.timeFormat,
                            ),
                          );
                        },
                      ),
                  ],
                ),
              );
            },
          ),
        const SizedBox(height: 12),
        Text(
          LocaleKeys.versionHistory_localOnly.tr(),
          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
        ),
      ],
    );
  }
}

class _SnapshotPreviewDialog extends StatefulWidget {
  const _SnapshotPreviewDialog({
    required this.documentId,
    required this.snapshotId,
  });

  final String documentId;
  final String snapshotId;

  @override
  State<_SnapshotPreviewDialog> createState() => _SnapshotPreviewDialogState();
}

class _SnapshotPreviewDialogState extends State<_SnapshotPreviewDialog> {
  late final Future<FlowyResult<DocumentSnapshotPreviewPB, FlowyError>>
      preview = DocumentService().getDocumentSnapshotPreview(
    documentId: widget.documentId,
    snapshotId: widget.snapshotId,
  );

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(LocaleKeys.versionHistory_previewTitle.tr()),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 520, maxHeight: 440),
        child: FutureBuilder<
            FlowyResult<DocumentSnapshotPreviewPB, FlowyError>>(
          future: preview,
          builder: (context, state) {
            if (state.connectionState != ConnectionState.done) {
              return Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const CircularProgressIndicator.adaptive(),
                    const SizedBox(height: 12),
                    Text(LocaleKeys.versionHistory_previewLoading.tr()),
                  ],
                ),
              );
            }

            final result = state.data;
            if (state.hasError || result == null) {
              return Center(
                child: Text(LocaleKeys.versionHistory_previewFailed.tr()),
              );
            }

            return result.fold(
              _previewContent,
              (_) => Center(
                child: Text(LocaleKeys.versionHistory_previewFailed.tr()),
              ),
            );
          },
        ),
      ),
      contentPadding: const EdgeInsets.fromLTRB(24, 16, 24, 12),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(LocaleKeys.versionHistory_close.tr()),
        ),
      ],
    );
  }

  Widget _previewContent(DocumentSnapshotPreviewPB snapshot) {
    if (!snapshot.isAvailable) {
      return Center(
        child: Text(LocaleKeys.versionHistory_previewUnavailable.tr()),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (snapshot.isTruncated)
          Text(
            LocaleKeys.versionHistory_previewTruncated.tr(),
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
          )
        else
          Text(
            LocaleKeys.versionHistory_previewTextOnly.tr(),
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
          ),
        const SizedBox(height: 12),
        Expanded(
          child: snapshot.text.trim().isEmpty
              ? Center(
                  child: Text(LocaleKeys.versionHistory_previewEmpty.tr()),
                )
              : SingleChildScrollView(
                  child: SelectableText(snapshot.text),
                ),
        ),
        const SizedBox(height: 12),
        Text(
          LocaleKeys.versionHistory_previewReadOnly.tr(),
          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
        ),
      ],
    );
  }
}

class _SnapshotComparisonDialog extends StatefulWidget {
  const _SnapshotComparisonDialog({
    required this.documentId,
    required this.newerSnapshotId,
    required this.olderSnapshotId,
    required this.newerCreatedAt,
    required this.olderCreatedAt,
    required this.dateFormat,
    required this.timeFormat,
  });

  final String documentId;
  final String newerSnapshotId;
  final String olderSnapshotId;
  final DateTime newerCreatedAt;
  final DateTime olderCreatedAt;
  final UserDateFormatPB dateFormat;
  final UserTimeFormatPB timeFormat;

  @override
  State<_SnapshotComparisonDialog> createState() =>
      _SnapshotComparisonDialogState();
}

class _SnapshotComparisonDialogState
    extends State<_SnapshotComparisonDialog> {
  late final Future<
      (FlowyResult<DocumentSnapshotPreviewPB, FlowyError>,
          FlowyResult<DocumentSnapshotPreviewPB, FlowyError>)> previews =
      _loadPreviews();

  Future<
      (FlowyResult<DocumentSnapshotPreviewPB, FlowyError>,
          FlowyResult<DocumentSnapshotPreviewPB, FlowyError>)> _loadPreviews()
      async {
    final service = DocumentService();
    final newer = await service.getDocumentSnapshotPreview(
      documentId: widget.documentId,
      snapshotId: widget.newerSnapshotId,
    );
    final older = await service.getDocumentSnapshotPreview(
      documentId: widget.documentId,
      snapshotId: widget.olderSnapshotId,
    );
    return (newer, older);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(LocaleKeys.versionHistory_compareTitle.tr()),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 620, maxHeight: 520),
        child: FutureBuilder<
            (FlowyResult<DocumentSnapshotPreviewPB, FlowyError>,
                FlowyResult<DocumentSnapshotPreviewPB, FlowyError>)>(
          future: previews,
          builder: (context, state) {
            if (state.connectionState != ConnectionState.done) {
              return Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const CircularProgressIndicator.adaptive(),
                    const SizedBox(height: 12),
                    Text(LocaleKeys.versionHistory_previewLoading.tr()),
                  ],
                ),
              );
            }

            final pair = state.data;
            if (state.hasError || pair == null) {
              return Center(
                child: Text(LocaleKeys.versionHistory_compareFailed.tr()),
              );
            }

            final (newerResult, olderResult) = pair;
            return newerResult.fold(
              (newer) => olderResult.fold(
                (older) => _comparisonContent(context, newer, older),
                (_) => Center(
                  child: Text(LocaleKeys.versionHistory_compareFailed.tr()),
                ),
              ),
              (_) => Center(
                child: Text(LocaleKeys.versionHistory_compareFailed.tr()),
              ),
            );
          },
        ),
      ),
      contentPadding: const EdgeInsets.fromLTRB(24, 16, 24, 12),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(LocaleKeys.versionHistory_close.tr()),
        ),
      ],
    );
  }

  Widget _comparisonContent(
    BuildContext context,
    DocumentSnapshotPreviewPB newer,
    DocumentSnapshotPreviewPB older,
  ) {
    if (newer.objectId != widget.documentId ||
        older.objectId != widget.documentId) {
      return Center(
        child: Text(LocaleKeys.versionHistory_compareFailed.tr()),
      );
    }
    if (!newer.isAvailable || !older.isAvailable) {
      return Center(
        child: Text(LocaleKeys.versionHistory_previewUnavailable.tr()),
      );
    }

    final diff = _compareSnapshotText(older.text, newer.text);
    final isLimited = older.isTruncated || newer.isTruncated || diff.truncated;
    final colors = Theme.of(context).colorScheme;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: _snapshotDateLabel(
                LocaleKeys.versionHistory_compareSelected.tr(),
                widget.newerCreatedAt,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _snapshotDateLabel(
                LocaleKeys.versionHistory_comparePrevious.tr(),
                widget.olderCreatedAt,
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 16,
          runSpacing: 8,
          children: [
            _diffLegend(
              Icons.add,
              colors.onPrimaryContainer,
              LocaleKeys.versionHistory_compareAdded.tr(),
            ),
            _diffLegend(
              Icons.remove,
              colors.onErrorContainer,
              LocaleKeys.versionHistory_compareRemoved.tr(),
            ),
          ],
        ),
        if (isLimited) ...[
          const SizedBox(height: 8),
          Text(
            LocaleKeys.versionHistory_compareLimited.tr(),
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: colors.onSurfaceVariant,
                ),
          ),
        ],
        const SizedBox(height: 8),
        Expanded(
          child: diff.isUnchanged
              ? Center(
                  child: Text(LocaleKeys.versionHistory_compareNoChanges.tr()),
                )
              : ListView.builder(
                  padding: EdgeInsets.zero,
                  itemCount: diff.lines.length,
                  itemBuilder: (context, index) {
                    final line = diff.lines[index];
                    final isAdded = line.kind == _SnapshotDiffKind.added;
                    final isRemoved = line.kind == _SnapshotDiffKind.removed;
                    final color = isAdded
                        ? colors.onPrimaryContainer
                        : isRemoved
                            ? colors.onErrorContainer
                            : null;
                    final background = isAdded
                        ? colors.primaryContainer
                        : isRemoved
                            ? colors.errorContainer
                            : null;
                    final marker = isAdded ? '+' : (isRemoved ? '−' : '');

                    return Container(
                      color: background,
                      padding: const EdgeInsets.symmetric(vertical: 2),
                      child: Row(
                        children: [
                          SizedBox(
                            width: 24,
                            child: Text(
                              marker,
                              textAlign: TextAlign.center,
                              textDirection: TextDirection.ltr,
                              style: color == null
                                  ? null
                                  : TextStyle(color: color),
                            ),
                          ),
                          Expanded(
                            child: SelectableText(
                              line.text,
                              style: color == null
                                  ? null
                                  : TextStyle(color: color),
                            ),
                          ),
                        ],
                      ),
                    );
                  },
                ),
        ),
        const SizedBox(height: 8),
        Text(
          LocaleKeys.versionHistory_previewReadOnly.tr(),
          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: colors.onSurfaceVariant,
              ),
        ),
      ],
    );
  }

  Widget _snapshotDateLabel(String label, DateTime date) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: Theme.of(context).textTheme.labelMedium),
        Text(
          widget.dateFormat.formatDate(date, true, widget.timeFormat),
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ],
    );
  }

  Widget _diffLegend(IconData icon, Color color, String label) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 16, color: color),
        const SizedBox(width: 4),
        Text(label, style: Theme.of(context).textTheme.bodySmall),
      ],
    );
  }
}

enum _SnapshotDiffKind { unchanged, added, removed }

class _SnapshotDiffLine {
  const _SnapshotDiffLine(this.kind, this.text);

  final _SnapshotDiffKind kind;
  final String text;
}

class _SnapshotTextDiff {
  const _SnapshotTextDiff(this.lines, this.truncated);

  final List<_SnapshotDiffLine> lines;
  final bool truncated;

  bool get isUnchanged =>
      lines.every((line) => line.kind == _SnapshotDiffKind.unchanged);
}

_SnapshotTextDiff _compareSnapshotText(String olderText, String newerText) {
  const maxLines = 180;
  final allOlderLines = olderText.split('\n');
  final allNewerLines = newerText.split('\n');
  final olderLines = allOlderLines.take(maxLines).toList(growable: false);
  final newerLines = allNewerLines.take(maxLines).toList(growable: false);
  final truncated =
      allOlderLines.length > maxLines || allNewerLines.length > maxLines;
  final lcs = List<List<int>>.generate(
    olderLines.length + 1,
    (_) => List<int>.filled(newerLines.length + 1, 0),
  );

  for (var older = olderLines.length - 1; older >= 0; older--) {
    for (var newer = newerLines.length - 1; newer >= 0; newer--) {
      lcs[older][newer] = olderLines[older] == newerLines[newer]
          ? lcs[older + 1][newer + 1] + 1
          : (lcs[older + 1][newer] >= lcs[older][newer + 1]
              ? lcs[older + 1][newer]
              : lcs[older][newer + 1]);
    }
  }

  final lines = <_SnapshotDiffLine>[];
  var older = 0;
  var newer = 0;
  while (older < olderLines.length || newer < newerLines.length) {
    if (older < olderLines.length &&
        newer < newerLines.length &&
        olderLines[older] == newerLines[newer]) {
      lines.add(_SnapshotDiffLine(
        _SnapshotDiffKind.unchanged,
        olderLines[older],
      ));
      older++;
      newer++;
    } else if (newer < newerLines.length &&
        (older >= olderLines.length ||
            lcs[older][newer + 1] > lcs[older + 1][newer])) {
      lines.add(_SnapshotDiffLine(
        _SnapshotDiffKind.added,
        newerLines[newer],
      ));
      newer++;
    } else {
      lines.add(_SnapshotDiffLine(
        _SnapshotDiffKind.removed,
        olderLines[older],
      ));
      older++;
    }
  }

  return _SnapshotTextDiff(List.unmodifiable(lines), truncated);
}
