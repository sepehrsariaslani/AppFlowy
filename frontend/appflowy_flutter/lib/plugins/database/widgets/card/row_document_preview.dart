import 'dart:async';
import 'dart:collection';
import 'dart:convert';

import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/document/application/document_listener.dart';
import 'package:appflowy/plugins/document/application/document_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-document/entities.pb.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart' as launcher;
import 'package:appflowy_backend/protobuf/flowy-user/user_profile.pb.dart';
import 'feed_media_image.dart';

/// Read-only preview; never creates a row document or opens an editor.
class RowDocumentPreview extends StatefulWidget {
  const RowDocumentPreview({
    super.key,
    required this.viewId,
    required this.rowMeta,
    this.feedMode = false,
    this.expanded = false,
    this.userProfile,
    this.showMedia = true,
  });

  final String viewId;
  final RowMetaPB rowMeta;
  final bool feedMode;
  final bool expanded;
  final UserProfilePB? userProfile;
  final bool showMedia;

  @override
  State<RowDocumentPreview> createState() => _RowDocumentPreviewState();
}

enum _PreviewStatus { loading, empty, text, noText, unavailable }

class _RowDocumentPreviewState extends State<RowDocumentPreview> {
  DocumentListener? _listener;
  Timer? _debounce;
  int _generation = 0;
  _PreviewStatus _status = _PreviewStatus.loading;
  String _text = '';
  List<_FeedBlock> _blocks = const [];
  bool _truncated = false;

  @override
  void initState() {
    super.initState();
    _listen();
    _load();
  }

  @override
  void didUpdateWidget(covariant RowDocumentPreview oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.viewId != widget.viewId ||
        oldWidget.rowMeta.documentId != widget.rowMeta.documentId) {
      _listen();
      _load();
    } else if (oldWidget.rowMeta.isDocumentEmpty !=
        widget.rowMeta.isDocumentEmpty || oldWidget.expanded != widget.expanded ||
        oldWidget.showMedia != widget.showMedia) {
      _load();
    }
  }

  void _listen() {
    _debounce?.cancel();
    final previous = _listener;
    if (previous != null) unawaited(previous.stop());
    _listener = null;
    if (widget.rowMeta.documentId.isEmpty) return;
    _listener = DocumentListener(id: widget.rowMeta.documentId)
      ..start(onDocEventUpdate: (_) {
        _debounce?.cancel();
        _debounce = Timer(const Duration(milliseconds: 350), () {
          if (mounted) _load();
        });
      });
  }

  Future<void> _load() async {
    final generation = ++_generation;
    final row = widget.rowMeta;
    final viewId = widget.viewId;
    bool current() => mounted && generation == _generation;
    void finish(_PreviewStatus status, [String text = '', List<_FeedBlock> blocks = const [], bool truncated = false]) {
      if (!current()) return;
      setState(() {
        _status = status;
        _text = text;
        _blocks = blocks;
        _truncated = truncated;
      });
    }

    if (row.isDocumentEmpty) {
      finish(_PreviewStatus.empty);
      return;
    }
    finish(_PreviewStatus.loading);
    await _PreviewReadQueue.run(() async {
      if (!current()) return;
      try {
        final rowResult = await RowBackendService(viewId: viewId).getRowMeta(
          row.id,
        );
        final latestRow = rowResult.fold((value) => value, (_) => null);
        if (!current()) return;
        if (latestRow == null ||
            latestRow.documentId != row.documentId ||
            latestRow.documentId.isEmpty) {
          finish(_PreviewStatus.unavailable);
          return;
        }
        if (latestRow.isDocumentEmpty) {
          finish(_PreviewStatus.empty);
          return;
        }
        final viewResult = await ViewBackendService.getView(
          latestRow.documentId,
        );
        if (!current()) return;
        if (viewResult.isFailure) {
          finish(_PreviewStatus.unavailable);
          return;
        }
        final result = await DocumentService().getDocument(
          documentId: latestRow.documentId,
        );
        if (!current()) return;
        final document = result.fold((value) => value, (_) => null);
        if (document == null) {
          finish(_PreviewStatus.unavailable);
          return;
        }
        if (widget.feedMode) {
          final (blocks, truncated) = _extractFeedBlocks(document, widget.expanded, widget.showMedia);
          finish(blocks.isEmpty ? _PreviewStatus.noText : _PreviewStatus.text,
            '', blocks, truncated);
        } else {
          final text = _extractPreview(document);
          finish(text.isEmpty ? _PreviewStatus.noText : _PreviewStatus.text, text);
        }
      } catch (_) {
        finish(_PreviewStatus.unavailable);
      }
    });
  }

  @override
  void dispose() {
    _generation++;
    _debounce?.cancel();
    final listener = _listener;
    if (listener != null) unawaited(listener.stop());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    if (widget.feedMode) return _buildFeedPreview(context);
    return Container(
      height: 100,
      width: double.infinity,
      padding: const EdgeInsetsDirectional.fromSTEB(12, 10, 12, 10),
      decoration: BoxDecoration(
        color: theme.colorScheme.onSurface.withOpacity(0.04),
        borderRadius: const BorderRadius.vertical(top: Radius.circular(4)),
      ),
      alignment: AlignmentDirectional.topStart,
      child: switch (_status) {
        _PreviewStatus.loading => const Center(
            child: SizedBox.square(
              dimension: 18,
              child: CircularProgressIndicator.adaptive(strokeWidth: 2),
            ),
          ),
        _PreviewStatus.text => Text(
            _text,
            maxLines: 4,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.start,
            style: theme.textTheme.bodySmall,
          ),
        _PreviewStatus.unavailable => Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(
                'databaseGallery.previewUnavailable'.tr(),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodySmall,
              ),
              Flexible(
                child: IconButton(
                  tooltip: 'databaseGallery.previewRetry'.tr(),
                  onPressed: _load,
                  icon: const Icon(Icons.refresh, size: 18),
                ),
              ),
            ],
          ),
        _PreviewStatus.empty || _PreviewStatus.noText => Center(
            child: Text(
              (_status == _PreviewStatus.empty
                      ? 'databaseGallery.previewEmpty'
                      : 'databaseGallery.previewNoText')
                  .tr(),
              textAlign: TextAlign.center,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodySmall,
            ),
          ),
      },
    );
  }
  Widget _renderBlock(BuildContext context, _FeedBlock block) {
    final theme = Theme.of(context);
    if (block.uploadType != null) {
      return FeedMediaImage(
        key: ValueKey(block.url),
        url: block.url!,
        uploadType: block.uploadType!,
        userProfile: widget.userProfile,
        height: widget.expanded ? 260 : 180,
      );
    }
    if (block.type == 'divider') return const Divider();
    if (block.type == 'file' || block.type == 'video' || block.type == 'audio') {
      return Row(children: [
        Icon(block.type == 'video' ? Icons.play_circle_outline :
          block.type == 'audio' ? Icons.audio_file_outlined : Icons.attach_file),
        const SizedBox(width: 8),
        Expanded(child: Text(block.text.isEmpty
            ? 'databaseFeed.attachment'.tr() : block.text,
          maxLines: 2, overflow: TextOverflow.ellipsis)),
        if (widget.expanded && block.type == 'video' && block.url != null)
          IconButton(
            tooltip: 'databaseFeed.openVideo'.tr(),
            icon: const Icon(Icons.open_in_new),
            onPressed: () async {
              try {
                await launcher.launchUrl(Uri.parse(block.url!),
                  mode: launcher.LaunchMode.externalApplication);
              } catch (_) {
                if (context.mounted) {
                  ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(
                    content: Text('databaseFeed.mediaUnavailable'.tr()),
                  ));
                }
              }
            },
          ),
      ]);
    }
    final prefix = switch (block.type) {
      'bulleted_list' => '• ',
      'numbered_list' => '– ',
      'todo_list' => block.checked ? '☑ ' : '☐ ',
      'quote' => '❝ ',
      _ => '',
    };
    final style = switch (block.type) {
      'heading' => theme.textTheme.titleMedium,
      'code' => theme.textTheme.bodySmall,
      'quote' => theme.textTheme.bodyMedium?.copyWith(fontStyle: FontStyle.italic),
      _ => theme.textTheme.bodyMedium,
    };
    final text = widget.expanded
        ? SelectableText(prefix + block.text, style: style)
        : Text(prefix + block.text, style: style, maxLines: 4,
            overflow: TextOverflow.ellipsis);
    return Padding(
      padding: EdgeInsetsDirectional.only(start: block.depth.clamp(0, 4).toDouble() * 12),
      child: text,
    );
  }

  Widget _buildFeedPreview(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.all(12),
      width: double.infinity,
      decoration: BoxDecoration(
        color: theme.colorScheme.onSurface.withOpacity(0.04),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_status == _PreviewStatus.loading)
            const Center(child: CircularProgressIndicator.adaptive(strokeWidth: 2)),
          if (_status == _PreviewStatus.text) ...[
            for (final block in _blocks)
              Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: _renderBlock(context, block),
              ),
            if (_truncated)
              Text('databaseFeed.moreContent'.tr(), style: theme.textTheme.labelSmall),
          ],
          if (_status == _PreviewStatus.unavailable)
            Row(children: [
              Expanded(child: Text('databaseGallery.previewUnavailable'.tr(),
                style: theme.textTheme.bodySmall)),
              IconButton(
                tooltip: 'databaseGallery.previewRetry'.tr(),
                onPressed: _load,
                icon: const Icon(Icons.refresh, size: 18),
              ),
            ]),
          if (_status == _PreviewStatus.empty || _status == _PreviewStatus.noText)
            Text((_status == _PreviewStatus.empty
                ? 'databaseGallery.previewEmpty'
                : 'databaseGallery.previewNoText').tr(),
              style: theme.textTheme.bodySmall),
        ],
      ),
    );
  }
}

/// Follow persisted child order. Omit embedded objects from text.
String _extractPreview(DocumentDataPB document, {
  int maxLength = 360,
  int maxBlocks = 200,
}) {
  final visited = <String>{};
  final pending = <String>[document.pageId];
  final snippets = <String>[];
  var length = 0;
  while (pending.isNotEmpty && visited.length < maxBlocks && length < maxLength) {
    final id = pending.removeLast();
    if (!visited.add(id)) continue;
    final block = document.blocks[id];
    if (block == null) continue;
    final children = document.meta.childrenMap[block.childrenId]?.children;
    if (children != null) pending.addAll(children.reversed);
    if (id == document.pageId) continue;
    try {
      dynamic delta;
      if (block.externalType == 'text') {
        final external = document.meta.textMap[block.externalId];
        if (external != null) delta = jsonDecode(external);
      }
      if (delta == null) {
        final data = jsonDecode(block.data);
        if (data is Map) delta = data['delta'];
      }
      if (delta is String) delta = jsonDecode(delta);
      if (delta is! List) continue;
      final buffer = StringBuffer();
      for (final operation in delta.whereType<Map>()) {
        final insert = operation['insert'];
        if (insert is String) buffer.write(insert);
      }
      final text = buffer.toString().trim();
      if (text.isEmpty) continue;
      final remaining = maxLength - length;
      final runes = text.runes;
      final clipped = String.fromCharCodes(runes.take(remaining));
      snippets.add(clipped + (runes.length > remaining ? '…' : ''));
      length += clipped.runes.length;
    } catch (_) {
      // Ignore unreadable blocks without exposing raw attributes.
    }
  }
  return snippets.join('\n');
}

class _FeedBlock {
  const _FeedBlock(this.type, this.text, this.depth, {
    this.url, this.uploadType, this.checked = false,
  });
  final String type;
  final String text;
  final int depth;
  final String? url;
  final FileUploadTypePB? uploadType;
  final bool checked;
}

/// Preserve persisted block order and nesting; limit materialized text and
/// images per card. Expanded mode has a larger, still bounded budget.
(List<_FeedBlock>, bool) _extractFeedBlocks(DocumentDataPB document, bool expanded, bool showMedia) {
  final visited = <String>{};
  final pending = <(String, int)>[(document.pageId, -1)];
  final blocks = <_FeedBlock>[];
  final maxBlocks = expanded ? 1000 : 200;
  final maxItems = expanded ? 300 : 12;
  final maxImages = expanded ? 20 : 2;
  final maxText = expanded ? 40000 : 1400;
  var imageCount = 0;
  var textCount = 0;
  var truncated = false;

  void image(dynamic url, dynamic type, int depth) {
    if (!showMedia || url is! String || url.isEmpty || url.length > 8192) return;
    if (imageCount >= maxImages || blocks.length >= maxItems) {
      truncated = true;
      return;
    }
    final uploadType = switch (type) {
      0 => FileUploadTypePB.LocalFile,
      1 => FileUploadTypePB.CloudFile,
      2 => FileUploadTypePB.NetworkFile,
      _ => null,
    };
    if (uploadType == null) return;
    blocks.add(_FeedBlock('image', '', depth, url: url, uploadType: uploadType));
    imageCount++;
  }

  while (pending.isNotEmpty && visited.length < maxBlocks &&
      blocks.length < maxItems && textCount < maxText) {
    final (id, depth) = pending.removeLast();
    if (!visited.add(id)) continue;
    final block = document.blocks[id];
    if (block == null) continue;
    final children = document.meta.childrenMap[block.childrenId]?.children;
    if (children != null) {
      pending.addAll(children.reversed.map((id) => (id, depth + 1)));
    }
    if (id == document.pageId) continue;
    try {
      final raw = jsonDecode(block.data);
      final data = raw is Map ? raw : const {};
      if (block.ty == 'image') {
        image(data['url'], data['image_type'], depth);
        continue;
      }
      if (block.ty == 'multi_image') {
        final images = data['images'];
        if (images is List) {
          for (final item in images.take(maxImages + 1).whereType<Map>()) {
            image(item['url'], item['type'], depth);
          }
          if (images.length > maxImages) truncated = true;
        }
        continue;
      }
      if (['file', 'video', 'audio', 'divider'].contains(block.ty)) {
        if (!showMedia && block.ty != 'divider') continue;
        final name = data['name'];
        final url = data['url'];
        final uri = url is String && url.length <= 8192 ? Uri.tryParse(url) : null;
        final externalVideo = block.ty == 'video' && uri != null &&
            (uri.scheme == 'https' || uri.scheme == 'http') && uri.host.isNotEmpty &&
            uri.userInfo.isEmpty;
        blocks.add(_FeedBlock(block.ty,
          name is String ? String.fromCharCodes(name.runes.take(200)) : '', depth,
          url: externalVideo ? url as String : null));
        continue;
      }
      dynamic delta = data['delta'];
      if (block.externalType == 'text') {
        final external = document.meta.textMap[block.externalId];
        if (external != null) delta = jsonDecode(external);
      }
      if (delta is String) delta = jsonDecode(delta);
      if (delta is! List) continue;
      final buffer = StringBuffer();
      final remaining = maxText - textCount;
      var count = 0;
      for (final operation in delta.whereType<Map>()) {
        final insert = operation['insert'];
        if (insert is! String) continue;
        final runes = insert.runes;
        final part = runes.take(remaining - count).toList();
        buffer.write(String.fromCharCodes(part));
        count += part.length;
        if (count >= remaining) {
          truncated = true;
          break;
        }
      }
      final text = buffer.toString().trim();
      if (text.isEmpty) continue;
      textCount += count;
      blocks.add(_FeedBlock(block.ty, text, depth, checked: data['checked'] == true));
    } catch (_) {
      // Ignore malformed blocks without rendering raw data.
    }
  }
  return (blocks, truncated || pending.isNotEmpty);
}

/// Bound concurrent reads even for a large gallery or feed.
class _PreviewReadQueue {
  static final _pending = Queue<Future<void> Function()>();
  static int _active = 0;

  static Future<void> run(Future<void> Function() action) {
    final done = Completer<void>();
    _pending.add(() async {
      try {
        await action();
        done.complete();
      } catch (error, stack) {
        done.completeError(error, stack);
      }
    });
    _drain();
    return done.future;
  }

  static void _drain() {
    while (_active < 4 && _pending.isNotEmpty) {
      _active++;
      final action = _pending.removeFirst();
      unawaited(action().whenComplete(() {
        _active--;
        _drain();
      }));
    }
  }
}
