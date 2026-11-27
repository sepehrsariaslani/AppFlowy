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

/// Read-only preview; never creates a row document or opens an editor.
class RowDocumentPreview extends StatefulWidget {
  const RowDocumentPreview({
    super.key,
    required this.viewId,
    required this.rowMeta,
    this.feedMode = false,
    this.expanded = false,
  });

  final String viewId;
  final RowMetaPB rowMeta;
  final bool feedMode;
  final bool expanded;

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
  List<String> _imageUrls = const [];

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
        widget.rowMeta.isDocumentEmpty) {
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
    void finish(_PreviewStatus status, [String text = '', List<String> images = const []]) {
      if (!current()) return;
      setState(() {
        _status = status;
        _text = text;
        _imageUrls = images;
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
        final text = _extractPreview(
          document,
          maxLength: widget.expanded ? 20000 : (widget.feedMode ? 900 : 360),
          maxBlocks: widget.expanded ? 1000 : 200,
        );
        final images = widget.feedMode ? _extractFeedImages(document) : <String>[];
        finish(
          text.isEmpty && images.isEmpty ? _PreviewStatus.noText : _PreviewStatus.text,
          text,
          images,
        );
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
          if (_status == _PreviewStatus.text && _text.isNotEmpty)
            Text(_text,
              maxLines: widget.expanded ? null : 8,
              overflow: widget.expanded ? TextOverflow.visible : TextOverflow.ellipsis,
              textAlign: TextAlign.start,
              style: theme.textTheme.bodyMedium,
            ),
          // Never send a cloud token to a URL read from an arbitrary document.
          // Internal/local block images require a trusted file resolver.
          for (final url in _imageUrls)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Image.network(
                url,
                height: 180,
                width: double.infinity,
                fit: BoxFit.contain,
                cacheWidth: 720,
                errorBuilder: (_, __, ___) => const SizedBox.shrink(),
              ),
            ),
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

/// First external HTTP(S) image in persisted child order. Never read arbitrary
/// local paths, embedded HTML, or use authentication headers on these URLs.
List<String> _extractFeedImages(DocumentDataPB document) {
  final visited = <String>{};
  final pending = <String>[document.pageId];
  while (pending.isNotEmpty && visited.length < 200) {
    final id = pending.removeLast();
    if (!visited.add(id)) continue;
    final block = document.blocks[id];
    if (block == null) continue;
    final children = document.meta.childrenMap[block.childrenId]?.children;
    if (children != null) pending.addAll(children.reversed);
    if (block.ty != 'image') continue;
    try {
      final data = jsonDecode(block.data);
      if (data is! Map || data['image_type'] != 2 || data['url'] is! String) continue;
      final url = data['url'] as String;
      final uri = Uri.tryParse(url);
      if (uri != null && (uri.scheme == 'https' || uri.scheme == 'http') &&
          uri.host.isNotEmpty && uri.userInfo.isEmpty) return [url];
    } catch (_) {
      // Ignore malformed image blocks.
    }
  }
  return const [];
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
