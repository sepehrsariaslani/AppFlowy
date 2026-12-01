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
                trailing: IconButton(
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
