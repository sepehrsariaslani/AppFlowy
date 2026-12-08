import 'dart:async';
import 'dart:collection';
import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/mobile/application/mobile_router.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/workspace/application/tabs/tabs_bloc.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:universal_platform/universal_platform.dart';

import 'feed_page_reference.dart';
import 'feed_reference_preview.dart';
import 'feed_ui.dart';
import 'feed_embed_preview.dart';
import 'package:flutter/services.dart';

import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/document/application/document_listener.dart';
import 'package:appflowy/plugins/document/application/document_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-document/entities.pb.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:flutter_math_fork/flutter_math.dart';
import 'feed_attachment.dart';
import 'feed_media_source.dart';
import 'feed_playback_source.dart';
import 'package:appflowy_backend/protobuf/flowy-user/user_profile.pb.dart';
import 'feed_media_image.dart';

/// Read-only preview; never creates a row document or opens an editor.
class RowDocumentPreview extends StatefulWidget {
  const RowDocumentPreview({
    super.key,
    required this.viewId,
    required this.rowMeta,
    this.feedMode = false,
    this.compact = false,
    this.galleryImagePreview = false,
    this.expanded = false,
    this.userProfile,
    this.showMedia = true,
  });

  final String viewId;
  final RowMetaPB rowMeta;
  final bool feedMode;
  /// A short, text-only row excerpt used by the compact List presentation.
  /// Compact previews fail closed if the row document is not readable.
  final bool compact;
  final bool galleryImagePreview;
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
  static const _pageSize = 20;
  int _page = 0;
  int _readerBudget = 300;
  bool _openingReference = false;
  final Map<String, bool> _toggleOverrides = {};
  final Map<String, GlobalKey> _headingKeys = {};

  /// Resolve an explicit, still-present reference through the existing
  /// folder permission and row APIs. Used for preview and navigation.
  Future<ViewPB?> _authorizedReference(_FeedBlock block) async {
    final targetId = block.referenceViewId;
    final blockId = block.blockId;
    if (targetId == null || blockId == null || !widget.expanded) return null;
    final sourceViewId = widget.viewId;
    final rowId = widget.rowMeta.id;
    final documentId = widget.rowMeta.documentId;
    final generation = _generation;
    bool current() => mounted && widget.expanded &&
        generation == _generation && widget.viewId == sourceViewId &&
        widget.rowMeta.id == rowId && widget.rowMeta.documentId == documentId;
    try {
      final access = RustPageAccessLevelRepositoryImpl();
      Future<bool> canRead(String id) async {
        final result = await access.getAccessLevel(id, failOnLookupError: true);
        return result.fold((value) => true, (_) => false);
      }
      final sourceView = await ViewBackendService.getView(sourceViewId);
      if (sourceView.isFailure || !await canRead(sourceViewId)) return null;
      final rowResult = await RowBackendService(viewId: sourceViewId).getRowMeta(rowId);
      final row = rowResult.fold((value) => value, (_) => null);
      if (!current() || row == null || row.documentId != documentId ||
          documentId.isEmpty || row.isDocumentEmpty) {
        return null;
      }
      final source = await ViewBackendService.getView(documentId);
      if (source.isFailure || !await canRead(documentId)) return null;
      final result = await DocumentService().getDocument(documentId: documentId);
      final document = result.fold((value) => value, (_) => null);
      final persisted = document?.blocks[blockId];
      if (!current() || persisted == null || persisted.ty != block.type) return null;
      final data = jsonDecode(persisted.data);
      if (data is! Map ||
          feedReferencedViewId(persisted.ty, data) != targetId) {
        return null;
      }
      final targetResult = await ViewBackendService.getView(targetId);
      final target = targetResult.fold((value) => value, (_) => null);
      if (target == null || !await canRead(targetId) || !current() ||
          !await canRead(sourceViewId) || !current()) {
        return null;
      }
      final supported = [
        ViewLayoutPB.Document, ViewLayoutPB.Grid,
        ViewLayoutPB.Board, ViewLayoutPB.Calendar,
      ];
      if (!supported.contains(target.layout) ||
          (block.type != 'sub_page' && target.layout == ViewLayoutPB.Document)) {
        return null;
      }
      return target;
    } catch (_) {
      return null;
    }
  }

  Future<bool> _authorizeLink(_FeedBlock block) async {
    if (!widget.expanded || block.blockId == null || block.url == null) return false;
    final generation = _generation;
    final sourceView = widget.viewId;
    final documentId = widget.rowMeta.documentId;
    final rowId = widget.rowMeta.id;
    bool current() => mounted && widget.expanded && generation == _generation &&
      widget.viewId == sourceView && widget.rowMeta.documentId == documentId &&
      widget.rowMeta.id == rowId;
    try {
      final view = await ViewBackendService.getView(sourceView);
      final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
        sourceView, failOnLookupError: true,);
      if (view.isFailure || access.isFailure || !current()) return false;
      final result = await RowBackendService(viewId: sourceView).getRowMeta(rowId);
      final row = result.fold((value) => value, (_) => null);
      if (row == null || row.documentId != documentId || row.isDocumentEmpty ||
          !current()) {
        return false;
      }
      final docView = await ViewBackendService.getView(documentId);
      final docAccess = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
        documentId, failOnLookupError: true,
      );
      if (docView.isFailure || docAccess.isFailure) return false;
      final doc = await DocumentService().getDocument(documentId: documentId);
      final value = doc.fold((value) => value, (_) => null);
      final persisted = value?.blocks[block.blockId!];
      if (persisted == null || persisted.ty != 'link_preview' || !current()) return false;
      final data = jsonDecode(persisted.data);
      return data is Map && data['url'] == block.url && current();
    } catch (_) {
      return false;
    }
  }

  Future<void> _openReference(_FeedBlock block) async {
    if (_openingReference || !widget.expanded) return;
    setState(() => _openingReference = true);
    try {
      final target = await _authorizedReference(block);
      if (!mounted) return;
      if (target == null) throw StateError('reference unavailable');
      if (UniversalPlatform.isDesktop) {
        final tabs = getIt<TabsBloc>();
        // Only dismiss an actual reader dialog; a docked Feed pane is not
        // a route and must never pop the containing workspace.
        if (ModalRoute.of(context) is PopupRoute) Navigator.of(context).pop();
        tabs.add(TabsEvent.openPlugin(plugin: target.plugin(), view: target));
      } else if (UniversalPlatform.isMobile) {
        await context.pushView(target);
      } else {
        throw StateError('unsupported platform');
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          SnackBar(content: Text('databaseFeed.referenceUnavailable'.tr())),
        );
      }
    } finally {
      if (mounted) setState(() => _openingReference = false);
    }
  }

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
        oldWidget.rowMeta.id != widget.rowMeta.id ||
        oldWidget.rowMeta.documentId != widget.rowMeta.documentId) {
      _page = 0;
      _readerBudget = 300;
      _toggleOverrides.clear();
      _headingKeys.clear();
      _listen();
      _load();
    } else if (oldWidget.rowMeta.isDocumentEmpty !=
        widget.rowMeta.isDocumentEmpty || oldWidget.expanded != widget.expanded ||
        oldWidget.compact != widget.compact ||
        oldWidget.showMedia != widget.showMedia ||
        oldWidget.galleryImagePreview != widget.galleryImagePreview ||
        oldWidget.feedMode != widget.feedMode) {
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
      },);
  }

  Future<void> _load() async {
    final generation = ++_generation;
    final row = widget.rowMeta;
    final viewId = widget.viewId;
    bool current() => mounted &&
        generation == _generation &&
        widget.viewId == viewId &&
        widget.rowMeta.id == row.id &&
        widget.rowMeta.documentId == row.documentId;
    void finish(_PreviewStatus status, [String text = '', List<_FeedBlock> blocks = const [], bool truncated = false]) {
      if (!current()) return;
      setState(() {
        _status = status;
        _text = text;
        _blocks = blocks;
        _truncated = truncated;
        if (status != _PreviewStatus.loading) {
          final visible = _visibleBlocks;
          if (_page * _pageSize >= visible.length) {
            _page = visible.isEmpty ? 0 : (visible.length - 1) ~/ _pageSize;
          }
        }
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
        if (widget.compact) {
          final access = RustPageAccessLevelRepositoryImpl();
          final canReadView = await access.canReadPage(viewId);
          if (!current()) return;
          final canReadDocument = canReadView &&
              await access.canReadPage(latestRow.documentId);
          if (!current()) return;
          if (!canReadDocument) {
            finish(_PreviewStatus.unavailable);
            return;
          }
        } else if (widget.feedMode) {
          final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
            latestRow.documentId,
            failOnLookupError: true,
          );
          if (!current()) return;
          if (access.isFailure) {
            finish(_PreviewStatus.unavailable);
            return;
          }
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
        // The row or permission can change while the document is loading.
        // Never show a compact preview if either can no longer be verified.
        if (widget.compact) {
          final latestResult = await RowBackendService(viewId: viewId)
              .getRowMeta(row.id);
          final currentRow = latestResult.fold((value) => value, (_) => null);
          if (!current()) return;
          if (currentRow == null ||
              currentRow.documentId != latestRow.documentId ||
              currentRow.isDocumentEmpty) {
            finish(_PreviewStatus.unavailable);
            return;
          }
          final access = RustPageAccessLevelRepositoryImpl();
          final canReadView = await access.canReadPage(viewId);
          if (!current()) return;
          final canReadDocument = canReadView &&
              await access.canReadPage(currentRow.documentId);
          if (!current()) return;
          if (!canReadDocument) {
            finish(_PreviewStatus.unavailable);
            return;
          }
        }
        if (widget.feedMode) {
          final (blocks, truncated) = _extractFeedBlocks(document, widget.expanded, widget.showMedia, _readerBudget);
          finish(blocks.isEmpty ? _PreviewStatus.noText : _PreviewStatus.text,
            '', blocks, truncated,);
        } else {
          final text = _extractPreview(
            document,
            maxLength: widget.compact ? 240 : 360,
            maxBlocks: widget.compact ? 120 : 200,
          );
          final image = widget.galleryImagePreview
              ? _extractPreviewImage(document)
              : null;
          final blocks = image == null ? <_FeedBlock>[] : [image];
          finish(text.isEmpty && blocks.isEmpty
              ? _PreviewStatus.noText : _PreviewStatus.text, text, blocks,);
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
    if (widget.compact) {
      final spacing = AppFlowyTheme.of(context).spacing;
      final imagePreview = _buildImagePreview(context, height: 72);
      if (imagePreview != null) {
        return Padding(
          padding: EdgeInsetsDirectional.only(
            top: spacing.xs,
            bottom: spacing.xs,
          ),
          child: imagePreview,
        );
      }
      final previewText = switch (_status) {
        _PreviewStatus.loading => null,
        _PreviewStatus.text => _text.trim().isEmpty
            ? 'databaseList.previewNoText'.tr()
            : _text,
        _PreviewStatus.empty => 'databaseList.previewEmpty'.tr(),
        _PreviewStatus.noText => 'databaseList.previewNoText'.tr(),
        _PreviewStatus.unavailable => 'databaseList.previewUnavailable'.tr(),
      };
      if (_status == _PreviewStatus.loading) {
        return Semantics(
          container: true,
          liveRegion: true,
          label: 'databaseList.previewLoading'.tr(),
          child: Padding(
            padding: EdgeInsetsDirectional.only(
              top: spacing.xs,
              bottom: spacing.xs,
            ),
            child: const SizedBox.square(
              dimension: 14,
              child: CircularProgressIndicator.adaptive(strokeWidth: 2),
            ),
          ),
        );
      }
      return Padding(
        padding: EdgeInsetsDirectional.only(
          top: spacing.xs,
          bottom: spacing.xs,
        ),
        child: Text(
          previewText!,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          textAlign: TextAlign.start,
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
      );
    }
    final imagePreview = _buildImagePreview(context, height: 100);
    if (imagePreview != null) return imagePreview;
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
            _text.isEmpty ? 'databaseGallery.previewNoText'.tr() : _text,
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

  Widget? _buildImagePreview(BuildContext context, {required double height}) {
    if (!widget.galleryImagePreview || _status != _PreviewStatus.text) {
      return null;
    }

    for (final block in _visibleBlocks) {
      if (block.type != 'image' ||
          block.url == null ||
          block.uploadType == null) {
        continue;
      }
      final radius = AppFlowyTheme.of(context).borderRadius.s;
      return Semantics(
        image: true,
        label: 'databaseGallery.previewMode_image'.tr(),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(radius),
          child: FeedMediaImage(
            key: ValueKey(block.url),
            url: block.url!,
            uploadType: block.uploadType!,
            userProfile: widget.userProfile,
            height: height,
          ),
        ),
      );
    }
    return null;
  }

  bool _collapsed(_FeedBlock block) =>
      _toggleOverrides[block.blockId] ?? block.collapsed;

  List<_FeedBlock> get _visibleBlocks {
    final result = <_FeedBlock>[];
    int? hiddenDepth;
    for (final block in _blocks) {
      if (hiddenDepth != null && block.depth > hiddenDepth) continue;
      hiddenDepth = null;
      result.add(block);
      if (block.type == 'toggle_list' && _collapsed(block)) {
        hiddenDepth = block.depth;
      }
    }
    return result;
  }

  void _toggleBlock(_FeedBlock block) {
    if (block.blockId == null) return;
    setState(() {
      _toggleOverrides[block.blockId!] = !_collapsed(block);
      final visible = _visibleBlocks;
      _page = _page.clamp(0, visible.isEmpty ? 0 :
        (visible.length - 1) ~/ _pageSize,).toInt();
    });
  }

  void _jumpToHeading(_FeedBlock heading) {
    setState(() {
      // Open the ancestors as well as a collapsed target. This changes only
      // the local reader state, never the underlying document.
      final ancestors = <_FeedBlock>[];
      for (final block in _blocks) {
        while (ancestors.isNotEmpty && ancestors.last.depth >= block.depth) {
          ancestors.removeLast();
        }
        if (identical(block, heading)) {
          for (final ancestor in ancestors) {
            if (ancestor.blockId != null) _toggleOverrides[ancestor.blockId!] = false;
          }
          break;
        }
        if (block.type == 'toggle_list') ancestors.add(block);
      }
      final index = _visibleBlocks.indexOf(heading);
      if (index >= 0) _page = index ~/ _pageSize;
    });
    final id = heading.blockId;
    if (id != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        final target = _headingKeys[id]?.currentContext;
        if (target != null) {
          Scrollable.ensureVisible(target, duration: const Duration(milliseconds: 220),
            alignment: 0.1,);
        }
      });
    }
  }

  Widget _outline(BuildContext context) {
    final theme = Theme.of(context);
    final headings = _blocks.where((block) =>
      block.type == 'heading' ||
      (block.type == 'toggle_list' && block.isToggleHeading),).take(80).toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text('databaseFeed.outlineTitle'.tr(), style: theme.textTheme.titleSmall),
      if (headings.isEmpty) Text('databaseFeed.outlineEmpty'.tr(),
        style: theme.textTheme.bodySmall,),
      for (final heading in headings.take(widget.expanded ? 80 : 3))
        Padding(
          padding: EdgeInsetsDirectional.only(start: (heading.headingLevel - 1).clamp(0, 5).toDouble() * 10),
          child: widget.expanded
            ? TextButton(
                style: TextButton.styleFrom(alignment: AlignmentDirectional.centerStart),
                onPressed: () => _jumpToHeading(heading),
                child: Text(heading.text, maxLines: 2, overflow: TextOverflow.ellipsis),
              )
            : Text(heading.text, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
    ],);
  }

  Widget _renderBlock(BuildContext context, _FeedBlock block) {
    final theme = Theme.of(context);
    if (block.type == 'image' && block.uploadType != null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          FeedMediaImage(
            key: ValueKey(block.url),
            url: block.url!,
            uploadType: block.uploadType!,
            userProfile: widget.userProfile,
            height: widget.expanded ? 260 : 180,
          ),
          if (widget.expanded)
            FeedAttachment(
              viewId: widget.viewId,
              rowId: widget.rowMeta.id,
              documentId: widget.rowMeta.documentId,
              name: 'databaseFeed.imageAttachment'.tr(),
              useUrlFileName: true,
              url: block.url!,
              uploadType: block.uploadType!,
              userProfile: widget.userProfile,
              interactive: true,
              icon: Icons.image_outlined,
            ),
        ],
      );
    }
    if (block.referenceViewId != null) {
      final isPage = block.type == 'sub_page';
      final label = (isPage
          ? 'databaseFeed.childPage'
          : 'databaseFeed.linkedDatabase').tr();
      final icon = isPage ? Icons.description_outlined : Icons.table_chart_outlined;
      return Padding(
        padding: EdgeInsetsDirectional.only(
          start: block.depth.clamp(0, 4).toDouble() * 12,
        ),
        child: widget.expanded
            ? FeedReferencePreview(
                key: ValueKey((block.blockId, block.referenceViewId)),
                targetId: block.referenceViewId!,
                expectedUserId: widget.userProfile?.id.toString(),
                label: label,
                icon: icon,
                authorize: () => _authorizedReference(block),
                onOpen: _openingReference ? null : () => _openReference(block),
              )
            : Row(
                children: [
                  Icon(icon, size: 18),
                  const SizedBox(width: 8),
                  Expanded(child: Text(label, style: theme.textTheme.bodySmall)),
                ],
              ),
      );
    }
    if (block.type == 'outline') return _outline(context);
    if (block.type == 'template_button') {
      return Row(children: [
        const Icon(Icons.lock_outline, size: 18),
        const SizedBox(width: 8),
        Expanded(child: Text(block.text.isEmpty
          ? 'databaseFeed.templateReadOnly'.tr() : block.text,),),
        Text('databaseFeed.templateReadOnly'.tr(), style: theme.textTheme.labelSmall),
      ],);
    }
    if (block.type == 'divider') return const Divider();
    if (block.type == 'math_equation') {
      return SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Math.tex(block.text, onErrorFallback: (_) => Text(block.text)),
      );
    }
    if (block.table.isNotEmpty) {
      final rows = block.table;
      return SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Table(
          defaultColumnWidth: const FixedColumnWidth(140),
          border: TableBorder.all(color: theme.dividerColor),
          children: [
            for (var row = 0; row < rows.length; row++)
              TableRow(children: [
                for (var col = 0; col < rows.first.length; col++)
                  Padding(
                    padding: const EdgeInsets.all(8),
                    child: Text(col < rows[row].length ? rows[row][col] : '',
                      style: theme.textTheme.bodySmall?.copyWith(
                        fontWeight: (row == 0 && block.headerRow ||
                            col == 0 && block.headerColumn) ? FontWeight.bold : null,
                      ),
                      maxLines: widget.expanded ? 12 : 3,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
              ],),
          ],
        ),
      );
    }
    if (block.type == 'link_preview' && block.url != null &&
        block.uploadType == FileUploadTypePB.NetworkFile) {
      return FeedEmbedPreview(
        key: ValueKey((block.blockId, block.url)),
        url: block.url!,
        isEmbed: block.isEmbed,
        interactive: widget.expanded,
        authorize: () => _authorizeLink(block),
      );
    }
    if (['file', 'video', 'audio', 'link_preview'].contains(block.type)) {
      if (block.uploadType != null && block.url != null) {
        return FeedAttachment(
          viewId: widget.viewId,
          rowId: widget.rowMeta.id,
          documentId: widget.rowMeta.documentId,
          name: block.text,
          url: block.url!,
          uploadType: block.uploadType!,
          userProfile: widget.userProfile,
          interactive: widget.expanded,
          playbackBlockId: block.blockId,
          playbackKind: block.type == 'link_preview' ? null :
            FeedPlaybackRequest.infer(block.text, block.url!) ??
              (block.uploadType != FileUploadTypePB.NetworkFile && block.type == 'video'
                ? FeedPlaybackKind.video : block.type == 'audio'
                ? FeedPlaybackKind.audio : null),
          allowDownload: block.type == 'file' || block.type == 'audio' ||
            (block.type == 'video' && block.uploadType != FileUploadTypePB.NetworkFile),
          icon: block.type == 'video' ? Icons.play_circle_outline :
            block.type == 'audio' ? Icons.audio_file_outlined :
            block.type == 'link_preview' ? Icons.link : Icons.attach_file,
        );
      }
      return Row(children: [
        const Icon(Icons.attach_file),
        const SizedBox(width: 8),
        Expanded(child: Text(block.text.isEmpty
            ? 'databaseFeed.attachment'.tr() : block.text,),),
      ],);
    }
    if (block.type == 'unsupported') {
      return Text('databaseFeed.unsupportedBlock'.tr(),
        style: theme.textTheme.labelSmall,);
    }
    final prefix = switch (block.type) {
      'bulleted_list' => '• ',
      'numbered_list' => '${block.listNumber ?? 1}. ',
      'toggle_list' => widget.expanded ? '' : (_collapsed(block) ? '▸ ' : '▾ '),
      'callout' => '◆ ',
      'todo_list' => block.checked ? '☑ ' : '☐ ',
      'quote' => '',
      _ => '',
    };
    final style = switch (block.type) {
      'heading' => switch (block.headingLevel) {
        1 => FeedUi.title(context)?.copyWith(fontSize: 22),
        2 => FeedUi.title(context)?.copyWith(fontSize: 18),
        _ => FeedUi.body(context)?.copyWith(fontWeight: FontWeight.w600),
      },
      'code' || 'code_block' => theme.textTheme.bodySmall?.copyWith(fontFamily: 'monospace'),
      'quote' => FeedUi.body(context),
      _ => FeedUi.body(context),
    };
    final spans = TextSpan(style: style, children: [
      if (prefix.isNotEmpty) TextSpan(text: prefix),
      if (block.runs.isEmpty) TextSpan(text: block.text)
      else for (final run in block.runs)
        TextSpan(text: run.text, style: TextStyle(
          fontWeight: run.bold ? FontWeight.bold : null,
          fontStyle: run.italic ? FontStyle.italic : null,
          decoration: TextDecoration.combine([
            if (run.underline || run.link) TextDecoration.underline,
            if (run.strike) TextDecoration.lineThrough,
          ]),
          color: run.link ? theme.colorScheme.primary : null,
          backgroundColor: run.code ? theme.colorScheme.surfaceContainerHighest : null,
        ),),
    ],);
    final text = widget.expanded
        ? SelectableText.rich(spans)
        : Text.rich(spans, maxLines: 4, overflow: TextOverflow.ellipsis);
    Widget content = text;
    if (block.type == 'toggle_list' && widget.expanded) {
      content = Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        FeedIconButton(
          tooltip: (_collapsed(block) ? 'databaseFeed.expandToggle' :
            'databaseFeed.collapseToggle').tr(),
          onPressed: () => _toggleBlock(block),
          icon: _collapsed(block)
            ? (Directionality.of(context) == TextDirection.rtl
                ? Icons.chevron_left : Icons.chevron_right)
            : Icons.expand_more,
        ),
        Expanded(child: Padding(padding: const EdgeInsets.symmetric(vertical: 4),
          child: text,),),
      ],);
    } else if (block.type == 'code' || block.type == 'code_block') {
      content = Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(color: theme.colorScheme.surfaceContainerHighest,
          borderRadius: BorderRadius.circular(6),),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (widget.expanded) Align(alignment: AlignmentDirectional.centerEnd,
            child: IconButton(
              tooltip: 'databaseFeed.copyCode'.tr(),
              onPressed: () => Clipboard.setData(ClipboardData(text: block.text)),
              icon: const Icon(Icons.copy, size: 18),
            ),),
          text,
        ],),
      );
    } else if (block.type == 'quote') {
      content = Container(
        decoration: BoxDecoration(border: BorderDirectional(
          start: BorderSide(color: theme.colorScheme.onSurface, width: 3),),),
        padding: const EdgeInsetsDirectional.fromSTEB(12, 3, 0, 3),
        child: text,
      );
    } else if (block.type == 'callout') {
      content = Container(padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: theme.colorScheme.surfaceContainerHighest,
          borderRadius: BorderRadius.circular(6),
          border: Border.all(color: theme.dividerColor),
        ), child: text,);
    }
    return Padding(
      padding: EdgeInsetsDirectional.only(start: block.depth.clamp(0, 4).toDouble() * 12),
      child: content,
    );
  }

  Widget _buildFeedPreview(BuildContext context) {
    final theme = Theme.of(context);
    final visible = _visibleBlocks;
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 8),
      width: double.infinity,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_status == _PreviewStatus.loading)
            const Center(child: CircularProgressIndicator.adaptive(strokeWidth: 2)),
          if (_status == _PreviewStatus.text) ...[
            for (final block in (widget.expanded
                ? visible.skip(_page * _pageSize).take(_pageSize) : visible))
              Padding(
                key: widget.expanded && block.blockId != null &&
                    (block.type == 'heading' ||
                      (block.type == 'toggle_list' && block.isToggleHeading))
                    ? _headingKeys.putIfAbsent(block.blockId!, () => GlobalKey())
                    : null,
                padding: EdgeInsets.only(bottom: block.type == 'heading' ? 8 : FeedUi.blockGap),
                child: _renderBlock(context, block),
              ),
            if (widget.expanded && (visible.length > _pageSize || _truncated))
              Row(children: [
                IconButton(
                  tooltip: 'databaseFeed.previousPage'.tr(),
                  onPressed: _page == 0 ? null : () => setState(() => _page--),
                  icon: const Icon(Icons.arrow_back),
                ),
                Expanded(child: Text(
                  'databaseFeed.readerPage'.tr(args: ['${_page + 1}']),
                  textAlign: TextAlign.center,
                ),),
                IconButton(
                  tooltip: 'databaseFeed.nextPage'.tr(),
                  onPressed: (_page + 1) * _pageSize < visible.length
                      ? () => setState(() => _page++)
                      : _truncated && _readerBudget < 3000
                          ? () {
                              setState(() {
                                _readerBudget = (_readerBudget + 300).clamp(300, 3000).toInt();
                                _page++;
                              });
                              _load();
                            }
                          : null,
                  icon: const Icon(Icons.arrow_forward),
                ),
              ],),
            if (_truncated && !widget.expanded)
              Text('databaseFeed.moreContent'.tr(), style: theme.textTheme.labelSmall),
            if (_truncated && widget.expanded && _readerBudget >= 3000)
              Text('databaseFeed.readerLimit'.tr(), style: theme.textTheme.labelSmall),
          ],
          if (_status == _PreviewStatus.unavailable)
            Row(children: [
              Expanded(child: Text('databaseGallery.previewUnavailable'.tr(),
                style: theme.textTheme.bodySmall,),),
              IconButton(
                tooltip: 'databaseGallery.previewRetry'.tr(),
                onPressed: _load,
                icon: const Icon(Icons.refresh, size: 18),
              ),
            ],),
          if (_status == _PreviewStatus.empty || _status == _PreviewStatus.noText)
            Text((_status == _PreviewStatus.empty
                ? 'databaseGallery.previewEmpty'
                : 'databaseGallery.previewNoText').tr(),
              style: theme.textTheme.bodySmall,),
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

/// Find the first supported image in document order without materializing
/// unrelated text or media. Bound traversal for large and malformed documents.
_FeedBlock? _extractPreviewImage(DocumentDataPB document) {
  const maxBlocks = 200;
  final visited = <String>{};
  final pending = <String>[document.pageId];

  _FeedBlock? image(dynamic url, dynamic type) {
    if (url is! String || url.isEmpty || url.length > 8192) return null;
    final uploadType = switch (type) {
      0 => FileUploadTypePB.LocalFile,
      1 => FileUploadTypePB.CloudFile,
      2 => FileUploadTypePB.NetworkFile,
      _ => null,
    };
    if (uploadType == null) return null;
    return _FeedBlock('image', '', 0, url: url, uploadType: uploadType);
  }

  while (pending.isNotEmpty && visited.length < maxBlocks) {
    final id = pending.removeLast();
    if (!visited.add(id)) continue;
    final block = document.blocks[id];
    if (block == null) continue;
    try {
      final raw = jsonDecode(block.data);
      final data = raw is Map ? raw : const {};
      if (block.ty == 'image') {
        final result = image(data['url'], data['image_type']);
        if (result != null) return result;
      } else if (block.ty == 'multi_image') {
        final images = data['images'];
        if (images is List) {
          for (final item in images.take(maxBlocks).whereType<Map>()) {
            final result = image(item['url'], item['type']);
            if (result != null) return result;
          }
        }
      }
      // Do not surface media hidden inside a collapsed toggle.
      if (block.ty == 'toggle_list' && data['collapsed'] == true) continue;
    } catch (_) {
      // A malformed block must not expose raw data or stop later siblings.
    }
    final children = document.meta.childrenMap[block.childrenId]?.children;
    if (children != null) pending.addAll(children.reversed);
  }
  return null;
}

class _FeedBlock {
  const _FeedBlock(this.type, this.text, this.depth, {
    this.url, this.uploadType, this.checked = false, this.blockId,
    this.runs = const [], this.headingLevel = 2, this.listNumber,
    this.table = const [], this.headerRow = false, this.headerColumn = false,
    this.referenceViewId, this.collapsed = false, this.isToggleHeading = false,
    this.isEmbed = false,
  });
  final String type;
  final String text;
  final int depth;
  final String? url;
  final String? blockId;
  final String? referenceViewId;
  final FileUploadTypePB? uploadType;
  final bool checked, collapsed, isToggleHeading, isEmbed;
  final List<_FeedTextRun> runs;
  final int headingLevel;
  final int? listNumber;
  final List<List<String>> table;
  final bool headerRow, headerColumn;
}

class _FeedTextRun {
  _FeedTextRun(this.text, Map attributes)
      : bold = attributes['bold'] == true,
        italic = attributes['italic'] == true,
        underline = attributes['underline'] == true,
        strike = attributes['strikethrough'] == true,
        code = attributes['code'] == true,
        link = attributes['href'] is String || attributes['link'] is String;
  final String text;
  final bool bold, italic, underline, strike, code, link;
}

/// Preserve persisted block order and nesting; limit materialized text and
/// images per card. Expanded mode has a larger, still bounded budget.
(List<_FeedBlock>, bool) _extractFeedBlocks(DocumentDataPB document, bool expanded, bool showMedia, int budget) {
  final visited = <String>{};
  final pending = <(String, int)>[(document.pageId, -1)];
  final blocks = <_FeedBlock>[];
  final maxBlocks = expanded ? budget * 4 : 200;
  final maxItems = expanded ? budget : 12;
  final maxImages = expanded ? budget : 2;
  final maxText = expanded ? budget * 160 : 1400;
  final listNumbers = <String, int>{};
  var imageCount = 0;
  var textCount = 0;
  var truncated = false;

  // Render bounded simple tables as tables rather than a flattened paragraph
  // sequence. Larger or non-text tables fall back to ordinary child traversal.
  List<List<String>>? tableRows(BlockPB table) {
    final rowIds = document.meta.childrenMap[table.childrenId]?.children;
    final rowLimit = expanded ? 30 : 4;
    final colLimit = expanded ? 12 : 4;
    if (rowIds == null || rowIds.isEmpty || rowIds.length > rowLimit) return null;
    final rows = <List<String>>[];
    final used = <String>{table.id};
    var characters = 0;
    for (final rowId in rowIds) {
      if (!used.add(rowId)) return null;
      final row = document.blocks[rowId];
      if (row == null || row.ty != 'simple_table_row') return null;
      final cellIds = document.meta.childrenMap[row.childrenId]?.children;
      if (cellIds == null || cellIds.isEmpty || cellIds.length > colLimit) return null;
      final cells = <String>[];
      for (final cellId in cellIds) {
        if (!used.add(cellId)) return null;
        final cell = document.blocks[cellId];
        if (cell == null || cell.ty != 'simple_table_cell') return null;
        final childIds = document.meta.childrenMap[cell.childrenId]?.children ?? [];
        if (childIds.length > 12) return null;
        final paragraphs = <String>[];
        for (final childId in childIds) {
          if (!used.add(childId)) return null;
          final child = document.blocks[childId];
          if (child == null || child.ty != 'paragraph' ||
              document.meta.childrenMap[child.childrenId]?.children.isNotEmpty == true) {
            return null;
          }
          final raw = jsonDecode(child.data);
          dynamic delta = raw is Map ? raw['delta'] : null;
          if (child.externalType == 'text') {
            final external = document.meta.textMap[child.externalId];
            if (external != null) delta = jsonDecode(external);
          }
          if (delta is String) delta = jsonDecode(delta);
          if (delta is! List) { paragraphs.add(''); continue; }
          final buffer = StringBuffer();
          for (final operation in delta.whereType<Map>()) {
            final insert = operation['insert'];
            if (insert is! String) return null;
            characters += insert.runes.length;
            if (characters > maxText - textCount) return null;
            buffer.write(insert);
          }
          paragraphs.add(buffer.toString().trim());
        }
        cells.add(paragraphs.join('\n'));
      }
      if (rows.isNotEmpty && cells.length != rows.first.length) return null;
      rows.add(cells);
    }
    textCount += characters;
    visited.addAll(used);
    return rows;
  }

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
      final referenceId = feedReferencedViewId(block.ty, data);
      if (referenceId != null) {
        blocks.add(_FeedBlock(block.ty, '', depth,
          blockId: id, referenceViewId: referenceId,),);
        continue;
      }
      if (block.ty == 'outline') {
        blocks.add(_FeedBlock('outline', '', depth, blockId: id));
        continue;
      }
      if (block.ty == 'template_button') {
        final label = data['label'];
        final text = label is String ? String.fromCharCodes(label.runes.take(200)) : '';
        blocks.add(_FeedBlock('template_button', text, depth, blockId: id));
        continue;
      }
      if (block.ty == 'simple_table') {
        final rows = tableRows(block);
        if (rows != null) {
          blocks.add(_FeedBlock(block.ty, '', depth, table: rows,
            headerRow: data['enable_header_row'] == true,
            headerColumn: data['enable_header_column'] == true,),);
          continue;
        }
      }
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
          if (showMedia && images.length > maxImages) truncated = true;
        }
        continue;
      }
      if (['file', 'video', 'audio', 'divider', 'link_preview'].contains(block.ty)) {
        if (!showMedia && block.ty != 'divider') continue;
        final name = data['name'];
        final url = data['url'];
        final uri = url is String ? FeedMediaSource.webUri(url) : null;
        // File blocks use the persisted FileUrlType enum. The current native
        // video block stores a web URL only; honor an explicit url_type if a
        // newer audio/video block supplies it, but never guess a private path.
        final type = data['url_type'];
        final uploadType = block.ty == 'file' || type != null ? switch (type ?? 0) {
          0 => FileUploadTypePB.LocalFile,
          1 => FileUploadTypePB.NetworkFile,
          2 => FileUploadTypePB.CloudFile,
          _ => null,
        } : uri != null ? FileUploadTypePB.NetworkFile : null;
        blocks.add(_FeedBlock(block.ty,
          name is String ? String.fromCharCodes(name.runes.take(200)) :
            (uri?.pathSegments.isNotEmpty == true
              ? uri!.pathSegments.last : uri?.host ?? ''), depth,
          url: url is String && url.length <= 8192 ? url : null,
          uploadType: uploadType, blockId: id,
          isEmbed: data['preview_type'] == 'embed',),);
        continue;
      }
      dynamic delta = data['delta'];
      if (block.externalType == 'text') {
        final external = document.meta.textMap[block.externalId];
        if (external != null) delta = jsonDecode(external);
      }
      if (delta is String) delta = jsonDecode(delta);
      if (delta is! List) {
        if (block.ty == 'toggle_list') {
          blocks.add(_FeedBlock('toggle_list', '', depth, blockId: id,
            collapsed: data['collapsed'] == true,),);
        } else if (block.ty == 'math_equation' && data['formula'] is String) {
          final formula = String.fromCharCodes((data['formula'] as String).runes.take(
            (maxText - textCount).clamp(0, 4000).toInt(),),);
          textCount += formula.runes.length;
          blocks.add(_FeedBlock('math_equation', formula, depth));
        } else if (expanded && children?.isNotEmpty != true &&
            !['paragraph', 'page'].contains(block.ty)) {
          blocks.add(_FeedBlock('unsupported', '', depth));
        }
        continue;
      }
      final buffer = StringBuffer();
      final runs = <_FeedTextRun>[];
      final remaining = maxText - textCount;
      var count = 0;
      for (final operation in delta.whereType<Map>()) {
        final insert = operation['insert'];
        if (insert is! String) continue;
        final runes = insert.runes;
        final part = runes.take(remaining - count).toList();
        final text = String.fromCharCodes(part);
        buffer.write(text);
        final attributes = operation['attributes'];
        if (text.isNotEmpty) runs.add(_FeedTextRun(text, attributes is Map ? attributes : const {}));
        count += part.length;
        if (count >= remaining) {
          truncated = true;
          break;
        }
      }
      final text = buffer.toString().trim();
      if (text.isEmpty && block.ty != 'toggle_list') continue;
      textCount += count;
      final parent = block.parentId;
      final number = block.ty == 'numbered_list'
          ? (listNumbers[parent] ?? 0) + 1 : null;
      listNumbers[parent] = number ?? 0;
      final level = data['level'];
      blocks.add(_FeedBlock(block.ty, text, depth, blockId: id,
        checked: data['checked'] == true, runs: runs,
        collapsed: data['collapsed'] == true,
        isToggleHeading: block.ty == 'toggle_list' && level is int,
        headingLevel: level is int ? level : 2, listNumber: number,),);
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
      }),);
    }
  }
}
