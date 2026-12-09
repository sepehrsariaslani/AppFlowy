import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/application/document_service.dart';
import 'package:appflowy/plugins/document/presentation/snapshot_text_diff.dart';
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

/// Opens the locally persisted snapshot history for a document.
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
          final dialog = showDocumentSnapshotHistory(context, documentId);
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

/// Opens the same guarded history flow from desktop and mobile document UI.
Future<void> showDocumentSnapshotHistory(
  BuildContext context,
  String documentId,
) {
  final appearance = context.read<AppearanceSettingsCubit>().state;
  return showDialog<void>(
    context: context,
    builder: (_) => _SnapshotHistoryDialog(
      documentId: documentId,
      dateFormat: appearance.dateFormat,
      timeFormat: appearance.timeFormat,
    ),
  );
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
  final List<String> _selectedSnapshotIds = [];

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
              (items) => items.any(
                (snapshot) => snapshot.objectId != widget.documentId,
              )
                  ? Center(child: Text(LocaleKeys.versionHistory_failed.tr()))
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
              final timestamp = _formatDate(snapshot);
              return ListTile(
                dense: true,
                leading: SizedBox(
                  width: 32,
                  child: Checkbox(
                    value: _selectedSnapshotIds.contains(snapshot.snapshotId),
                    onChanged: (_) => _toggleSnapshot(snapshot.snapshotId),
                  ),
                ),
                title: Text(timestamp),
                onTap: () => showDialog<void>(
                  context: context,
                  barrierDismissible: false,
                  builder: (_) => _SnapshotPreviewDialog(
                    documentId: widget.documentId,
                    snapshotId: snapshot.snapshotId,
                  ),
                ),
                trailing: IconButton(
                  tooltip: LocaleKeys.versionHistory_preview.tr(),
                  icon: const Icon(Icons.visibility_outlined),
                  onPressed: () => showDialog<void>(
                    context: context,
                    barrierDismissible: false,
                    builder: (_) => _SnapshotPreviewDialog(
                      documentId: widget.documentId,
                      snapshotId: snapshot.snapshotId,
                    ),
                  ),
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
        if (items.length > 1) ...[
          const SizedBox(height: 8),
          Text(
            LocaleKeys.versionHistory_compareHint.tr(),
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
          ),
          const SizedBox(height: 4),
          Align(
            alignment: AlignmentDirectional.centerEnd,
            child: FilledButton.tonalIcon(
              onPressed: _selectedSnapshotIds.length == 2
                  ? () => _compareSnapshots(context, items)
                  : null,
              icon: const Icon(Icons.compare_arrows),
              label: Text(LocaleKeys.versionHistory_compare.tr()),
            ),
          ),
        ],
      ],
    );
  }

  String _formatDate(DocumentSnapshotMetaPB snapshot) {
    final createdAt = DateTime.fromMillisecondsSinceEpoch(
      snapshot.createdAt.toInt() * 1000,
    ).toLocal();
    return widget.dateFormat.formatDate(
      createdAt,
      true,
      widget.timeFormat,
    );
  }

  void _toggleSnapshot(String snapshotId) {
    setState(() {
      if (_selectedSnapshotIds.contains(snapshotId)) {
        _selectedSnapshotIds.remove(snapshotId);
      } else {
        if (_selectedSnapshotIds.length == 2) {
          _selectedSnapshotIds.removeAt(0);
        }
        _selectedSnapshotIds.add(snapshotId);
      }
    });
  }

  Future<void> _compareSnapshots(
    BuildContext context,
    List<DocumentSnapshotMetaPB> snapshots,
  ) async {
    final selected = snapshots
        .where((snapshot) =>
            _selectedSnapshotIds.contains(snapshot.snapshotId),)
        .toList();
    if (selected.length != 2) return;
    // The metadata list is newest first, so keep the comparison chronological.
    final newer = selected[0];
    final older = selected[1];
    await showDialog<void>(
      context: context,
      builder: (_) => _SnapshotCompareDialog(
        documentId: widget.documentId,
        olderSnapshot: older,
        newerSnapshot: newer,
        olderDate: _formatDate(older),
        newerDate: _formatDate(newer),
      ),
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
  bool _isRestoring = false;
  bool _restoreFailed = false;
  bool _restoreRefreshFailed = false;

  bool get _canRestore =>
      DocumentBloc.findOpen(widget.documentId)?.canRestoreSnapshotLocally ??
      false;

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
        if (_canRestore)
          TextButton.icon(
            onPressed: _isRestoring ? null : _confirmRestore,
            icon: _isRestoring
                ? const SizedBox.square(
                    dimension: 14,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.restore),
            label: Text(LocaleKeys.versionHistory_restore.tr()),
          ),
        TextButton(
          onPressed: _isRestoring ? null : () => Navigator.of(context).pop(),
          child: Text(LocaleKeys.versionHistory_close.tr()),
        ),
      ],
    );
  }

  Widget _previewContent(DocumentSnapshotPreviewPB snapshot) {
    if (snapshot.objectId != widget.documentId) {
      return Center(
        child: Text(LocaleKeys.versionHistory_previewFailed.tr()),
      );
    }
    if (!snapshot.isAvailable) {
      return Center(
        child: Text(LocaleKeys.versionHistory_previewUnavailable.tr()),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (_restoreFailed) ...[
          Text(
            LocaleKeys.versionHistory_restoreFailed.tr(),
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
          const SizedBox(height: 8),
        ],
        if (_restoreRefreshFailed) ...[
          Text(
            LocaleKeys.versionHistory_restoreRefreshFailed.tr(),
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
          const SizedBox(height: 8),
        ],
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

  Future<void> _confirmRestore() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(LocaleKeys.versionHistory_restoreTitle.tr()),
        content: Text(LocaleKeys.versionHistory_restoreWarning.tr()),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: Text(LocaleKeys.versionHistory_cancel.tr()),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(LocaleKeys.versionHistory_restore.tr()),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    final documentBloc = DocumentBloc.findOpen(widget.documentId);
    if (documentBloc == null || !documentBloc.canRestoreSnapshotLocally) {
      setState(() {
        _restoreFailed = true;
        _restoreRefreshFailed = false;
      });
      return;
    }

    setState(() {
      _isRestoring = true;
      _restoreFailed = false;
      _restoreRefreshFailed = false;
    });
    var restored = false;
    try {
      final success = await documentBloc.runAfterPendingEditorWrites(() async {
        final result = await DocumentService().restoreDocumentSnapshot(
          documentId: widget.documentId,
          snapshotId: widget.snapshotId,
        );
        restored = result.fold((_) => true, (_) => false);
        if (restored) {
          await documentBloc.forceReloadDocumentState();
        }
        return restored;
      });
      if (!success) {
        if (mounted) {
          setState(() {
            _isRestoring = false;
            _restoreFailed = true;
          });
        }
        return;
      }

      if (!mounted) return;
      final navigator = Navigator.of(context);
      final messenger = ScaffoldMessenger.maybeOf(context);
      navigator.pop();
      navigator.pop();
      messenger?.showSnackBar(
        SnackBar(
          content: Text(LocaleKeys.versionHistory_restoreSuccess.tr()),
        ),
      );
    } catch (_) {
      if (mounted) {
        setState(() {
          _isRestoring = false;
          _restoreFailed = !restored;
          _restoreRefreshFailed = restored;
        });
      }
    }
  }
}

class _SnapshotCompareDialog extends StatelessWidget {
  const _SnapshotCompareDialog({
    required this.documentId,
    required this.olderSnapshot,
    required this.newerSnapshot,
    required this.olderDate,
    required this.newerDate,
  });

  final String documentId;
  final DocumentSnapshotMetaPB olderSnapshot;
  final DocumentSnapshotMetaPB newerSnapshot;
  final String olderDate;
  final String newerDate;

  Future<(FlowyResult<DocumentSnapshotPreviewPB, FlowyError>,
      FlowyResult<DocumentSnapshotPreviewPB, FlowyError>)> _loadPreviews() async {
    final older = DocumentService().getDocumentSnapshotPreview(
      documentId: documentId,
      snapshotId: olderSnapshot.snapshotId,
    );
    final newer = DocumentService().getDocumentSnapshotPreview(
      documentId: documentId,
      snapshotId: newerSnapshot.snapshotId,
    );
    return (await older, await newer);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(LocaleKeys.versionHistory_compareTitle.tr()),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 620, maxHeight: 500),
        child: FutureBuilder(
          future: _loadPreviews(),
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
                child: Text(LocaleKeys.versionHistory_compareUnavailable.tr()),
              );
            }
            final older = pair.$1.fold((value) => value, (_) => null);
            final newer = pair.$2.fold((value) => value, (_) => null);
            if (older == null || newer == null ||
                older.objectId != documentId ||
                newer.objectId != documentId ||
                !older.isAvailable || !newer.isAvailable ||
                older.isTruncated || newer.isTruncated) {
              return Center(
                child: Text(LocaleKeys.versionHistory_compareUnavailable.tr()),
              );
            }
            final lines = diffSnapshotText(older.text, newer.text);
            if (lines == null) {
              return Center(
                child: Text(LocaleKeys.versionHistory_compareTooLarge.tr()),
              );
            }
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('${LocaleKeys.versionHistory_olderVersion.tr()}: $olderDate'),
                Text('${LocaleKeys.versionHistory_newerVersion.tr()}: $newerDate'),
                const SizedBox(height: 12),
                Expanded(
                  child: ListView.builder(
                    itemCount: lines.length,
                    itemBuilder: (context, index) => _DiffLineTile(
                      line: lines[index],
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(LocaleKeys.versionHistory_close.tr()),
        ),
      ],
    );
  }
}

class _DiffLineTile extends StatelessWidget {
  const _DiffLineTile({required this.line});

  final SnapshotDiffLine line;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final (background, marker, label) = switch (line.kind) {
      SnapshotDiffKind.added => (
          colorScheme.secondaryContainer,
          '+',
          LocaleKeys.versionHistory_added.tr(),
        ),
      SnapshotDiffKind.removed => (
          colorScheme.errorContainer,
          '−',
          LocaleKeys.versionHistory_removed.tr(),
        ),
      SnapshotDiffKind.unchanged => (
          colorScheme.surface,
          ' ',
          LocaleKeys.versionHistory_unchanged.tr(),
        ),
    };
    return Semantics(
      label: '$label: ${line.text}',
      child: ExcludeSemantics(
        child: Container(
          width: double.infinity,
          color: background,
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          child: Text(
            '$marker ${line.text}',
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: colorScheme.onSurface,
                  fontFamily: 'monospace',
                ),
          ),
        ),
      ),
    );
  }
}
