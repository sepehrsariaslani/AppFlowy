import 'dart:io';

import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/file_picker/file_picker_impl.dart';
import 'package:flutter/material.dart';
import 'package:path/path.dart' as p;
import 'package:universal_platform/universal_platform.dart';
import 'package:url_launcher/url_launcher.dart' as launcher;

import 'feed_media_source.dart';
import 'feed_playback_dialog.dart';
import 'feed_playback_source.dart';

/// Explicitly initiated attachment actions for the expanded Feed reader.
/// No automatic download, no executable launch of a managed local file.
class FeedAttachment extends StatefulWidget {
  const FeedAttachment({
    super.key,
    required this.viewId,
    required this.rowId,
    required this.name,
    required this.url,
    required this.uploadType,
    this.documentId,
    this.userProfile,
    this.icon = Icons.attach_file,
    this.interactive = false,
    this.allowDownload = true,
    this.useUrlFileName = false,
    this.playbackKind,
    this.playbackBlockId,
    this.playbackFieldId,
    this.playbackFileId,
  });

  final String viewId;
  final String rowId;
  final String? documentId;
  final String name;
  final String url;
  final FileUploadTypePB uploadType;
  final UserProfilePB? userProfile;
  final IconData icon;
  final bool interactive;
  final bool allowDownload;
  final bool useUrlFileName;
  final FeedPlaybackKind? playbackKind;
  final String? playbackBlockId, playbackFieldId, playbackFileId;

  @override
  State<FeedAttachment> createState() => _FeedAttachmentState();
}

class _FeedAttachmentState extends State<FeedAttachment> {
  static const _maxBytes = 64 * 1024 * 1024;
  bool _busy = false;
  HttpClient? _client;
  int _generation = 0;

  @override
  void didUpdateWidget(covariant FeedAttachment oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.url != widget.url || oldWidget.rowId != widget.rowId ||
        oldWidget.uploadType != widget.uploadType ||
        oldWidget.viewId != widget.viewId ||
        oldWidget.documentId != widget.documentId ||
        oldWidget.userProfile?.id != widget.userProfile?.id) {
      _generation++;
      _client?.close(force: true);
      _busy = false;
    }
  }

  @override
  void dispose() {
    _generation++;
    _client?.close(force: true);
    super.dispose();
  }

  Future<bool> _canRead() async {
    final view = await ViewBackendService.getView(widget.viewId);
    if (view.isFailure) return false;
    final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
      widget.viewId, failOnLookupError: true,
    );
    if (access.isFailure) return false;
    final result = await RowBackendService(viewId: widget.viewId).getRowMeta(widget.rowId);
    final row = result.fold((value) => value, (_) => null);
    if (row == null) return false;
    final documentId = widget.documentId;
    if (documentId == null) return true;
    if (row.documentId != documentId || row.isDocumentEmpty) return false;
    final doc = await ViewBackendService.getView(documentId);
    if (doc.isFailure) return false;
    final documentAccess = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
      documentId, failOnLookupError: true,
    );
    return !documentAccess.isFailure;
  }

  String _fileName() {
    final uri = Uri.tryParse(widget.url);
    final urlName = widget.uploadType == FileUploadTypePB.LocalFile &&
        !widget.url.startsWith('file:') ? widget.url :
        (uri?.pathSegments.isNotEmpty == true ? uri!.pathSegments.last : '');
    final rawName = widget.useUrlFileName || widget.name.trim().isEmpty
        ? urlName : widget.name;
    final name = p.basename(rawName.replaceAll('\\', '/'))
        .replaceAll(RegExp(r'[<>:"/\\|?*\x00-\x1f]'), '_').trim();
    return name.isEmpty || name == '.' || name == '..'
        ? 'attachment' : String.fromCharCodes(name.runes.take(180));
  }

  void _message(String key) {
    if (mounted) {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(
        SnackBar(content: Text(key.tr())),
      );
    }
  }

  Future<void> _act({required bool openLink}) async {
    if (_busy || !widget.interactive) return;
    final generation = ++_generation;
    bool active() => mounted && generation == _generation;
    setState(() => _busy = true);
    final source = FeedMediaSource(widget.url, widget.uploadType, widget.userProfile);
    try {
      final fileName = _fileName();
      if (!await _canRead() || !active()) throw StateError('unavailable');
      if (openLink) {
        final uri = FeedMediaSource.webUri(source.url);
        if (source.type != FileUploadTypePB.NetworkFile || uri == null ||
            !await launcher.launchUrl(uri, mode: launcher.LaunchMode.externalApplication)) {
          throw StateError('unavailable');
        }
        return;
      }
      final client = HttpClient()..connectionTimeout = const Duration(seconds: 15);
      _client = client;
      final bytes = await source.read(client: client, maxBytes: _maxBytes, active: active);
      if (!active()) return;
      if (bytes == null || !await _canRead() || !active()) throw StateError('unavailable');
      if (UniversalPlatform.isMobile) {
        final saved = await FilePicker().saveFile(fileName: fileName, bytes: bytes);
        if (saved != null && active()) _message('databaseFeed.downloaded');
      } else {
        final path = await FilePicker().saveFile(fileName: fileName);
        if (path == null || !active()) return;
        if (!await _canRead() || !active()) throw StateError('unavailable');
        await File(path).writeAsBytes(bytes, flush: true);
        if (active()) _message('databaseFeed.downloaded');
      }
    } catch (_) {
      if (active()) _message('databaseFeed.downloadFailed');
    } finally {
      if (active()) {
        _client?.close(force: true);
        _client = null;
        setState(() => _busy = false);
      }
    }
  }

  Future<void> _play() async {
    final kind = widget.playbackKind;
    if (_busy || kind == null || widget.url.isEmpty) return;
    await FeedPlaybackDialog.show(context, FeedPlaybackRequest(
      viewId: widget.viewId, rowId: widget.rowId,
      documentId: widget.documentId, name: widget.name, url: widget.url,
      blockId: widget.playbackBlockId, fieldId: widget.playbackFieldId,
      fileId: widget.playbackFileId,
      uploadType: widget.uploadType, kind: kind, profile: widget.userProfile,
    ),);
  }

  @override
  Widget build(BuildContext context) => Row(
    children: [
      Icon(widget.icon, size: 20),
      const SizedBox(width: 8),
      Expanded(child: Text(widget.name.isEmpty
          ? 'databaseFeed.attachment'.tr() : widget.name,
        maxLines: 2, overflow: TextOverflow.ellipsis,),),
      if (widget.playbackKind != null && widget.url.isNotEmpty)
        IconButton(
          tooltip: 'feedPlayback.play'.tr(),
          icon: const Icon(Icons.play_circle_outline),
          onPressed: _busy ? null : _play,
        ),
      if (widget.interactive && widget.url.isNotEmpty) ...[
        if (_busy)
          const SizedBox.square(dimension: 20,
            child: CircularProgressIndicator.adaptive(strokeWidth: 2),)
        else ...[
          if (widget.uploadType == FileUploadTypePB.NetworkFile &&
              FeedMediaSource.webUri(widget.url) != null)
            IconButton(
              tooltip: 'databaseFeed.openLink'.tr(),
              icon: const Icon(Icons.open_in_new),
              onPressed: () => _act(openLink: true),
            ),
          if (widget.allowDownload) IconButton(
            tooltip: 'databaseFeed.download'.tr(),
            icon: const Icon(Icons.download_outlined),
            onPressed: () => _act(openLink: false),
          ),
        ],
      ],
    ],
  );
}
