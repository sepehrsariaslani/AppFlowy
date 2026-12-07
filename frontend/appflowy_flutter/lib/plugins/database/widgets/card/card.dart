import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/mobile/application/page_style/document_page_style_bloc.dart';
import 'package:appflowy/mobile/presentation/database/card/card.dart';
import 'package:appflowy/plugins/database/application/field/field_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_cache.dart';
import 'package:appflowy/plugins/database/application/row/row_controller.dart';
import 'package:appflowy/plugins/database/grid/presentation/widgets/row/action.dart';
import 'package:appflowy/shared/af_image.dart';
import 'package:appflowy/shared/flowy_gradient_colors.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-user/user_profile.pb.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:collection/collection.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flowy_infra_ui/style_widget/hover.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:universal_platform/universal_platform.dart';

import '../cell/card_cell_builder.dart';
import '../cell/card_cell_style_maps/mobile_board_card_cell_style.dart';
import '../cell/card_cell_skeleton/card_cell.dart';
import 'card_bloc.dart';
import 'feed_media_image.dart';
import 'feed_ui.dart';
import 'feed_attachment.dart';
import 'feed_playback_source.dart';
import '../row/row_comments.dart';
import 'package:appflowy/plugins/database/application/cell/bloc/media_cell_bloc.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller_builder.dart';
import 'package:easy_localization/easy_localization.dart';
import 'row_document_preview.dart';
import 'container/accessory.dart';
import 'container/card_container.dart';
import 'container/mobile_row_card_tap_target.dart';

/// Edit a database row with card style widget
class RowCard extends StatefulWidget {
  const RowCard({
    super.key,
    required this.fieldController,
    required this.rowMeta,
    required this.viewId,
    required this.isEditing,
    required this.rowCache,
    required this.cellBuilder,
    required this.onTap,
    required this.onStartEditing,
    required this.onEndEditing,
    required this.styleConfiguration,
    this.onShiftTap,
    this.groupingFieldId,
    this.groupId,
    required this.userProfile,
    this.isCompact = false,
    this.showCover = true,
    this.showDocumentPreview = false,
    this.compactDocumentPreview = false,
    this.galleryImagePreview = false,
    this.documentPreviewRevision = 0,
    this.visiblePropertyIds,
    this.forcePrimary = false,
    this.feedMode = false,
    this.expandedFeedPreview = false,
    this.showFeedMedia = true,
    this.feedOnOpen,
    this.feedOnRead,
    this.feedDiscussionExpanded = false,
    this.feedToggleDiscussion,
    this.feedCompactProperties = true,
  });

  final FieldController fieldController;
  final RowMetaPB rowMeta;
  final String viewId;
  final String? groupingFieldId;
  final String? groupId;

  final bool isEditing;
  final RowCache rowCache;

  /// The [CardCellBuilder] is used to build the card cells.
  final CardCellBuilder cellBuilder;

  /// Called when the user taps on the card.
  final void Function(BuildContext context) onTap;

  final void Function(BuildContext context)? onShiftTap;

  /// Called when the user starts editing the card.
  final VoidCallback onStartEditing;

  /// Called when the user ends editing the card.
  final VoidCallback onEndEditing;

  final RowCardStyleConfiguration styleConfiguration;

  /// Specifically the token is used to handle requests to retrieve images
  /// from cloud storage, such as the card cover.
  final UserProfilePB? userProfile;

  /// Whether the card is in a narrow space.
  /// This is used to determine eg. the Cover height.
  final bool isCompact;

  final bool showCover;
  final bool showDocumentPreview;
  final bool compactDocumentPreview;
  final bool galleryImagePreview;
  final int documentPreviewRevision;
  final Set<String>? visiblePropertyIds;
  /// Gallery and list cards keep the primary field visible even if hidden in
  /// the underlying grid, and use it as the title cell.
  final bool forcePrimary;
  final bool feedMode;
  final bool expandedFeedPreview;
  final bool showFeedMedia;
  final VoidCallback? feedOnOpen, feedOnRead, feedToggleDiscussion;
  final bool feedDiscussionExpanded, feedCompactProperties;

  @override
  State<RowCard> createState() => _RowCardState();
}

class _RowCardState extends State<RowCard> {
  final popoverController = PopoverController();
  late CardBloc _cardBloc;

  @override
  void initState() {
    super.initState();
    _cardBloc = _createCardBloc();
  }

  CardBloc _createCardBloc() {
    final rowController = RowController(
      viewId: widget.viewId,
      rowMeta: widget.rowMeta,
      rowCache: widget.rowCache,
    );

    return CardBloc(
      fieldController: widget.fieldController,
      viewId: widget.viewId,
      groupFieldId: widget.groupingFieldId,
      isEditing: widget.isEditing,
      rowController: rowController,
      feedMode: widget.feedMode,
      forcePrimary: widget.forcePrimary,
      visiblePropertyIds: widget.visiblePropertyIds,
    )..add(const CardEvent.initial());
  }

  @override
  void didUpdateWidget(covariant oldWidget) {
    if (!_samePropertySelection(
      oldWidget.visiblePropertyIds,
      widget.visiblePropertyIds,
    )) {
      final previous = _cardBloc;
      _cardBloc = _createCardBloc();
      previous.close();
    }
    if (widget.isEditing != _cardBloc.state.isEditing) {
      _cardBloc.add(CardEvent.setIsEditing(widget.isEditing));
    }
    super.didUpdateWidget(oldWidget);
  }

  @override
  void dispose() {
    _cardBloc.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return BlocProvider.value(
      value: _cardBloc,
      child: BlocListener<CardBloc, CardState>(
        listenWhen: (previous, current) =>
            previous.isEditing != current.isEditing,
        listener: (context, state) {
          if (!state.isEditing) {
            widget.onEndEditing();
          }
        },
        child: widget.feedMode ? _feed() :
            (UniversalPlatform.isMobile ? _mobile() : _desktop()),
      ),
    );
  }

  // A feed is a read-only preview. It deliberately omits the inline editor,
  // card action popover and desktop intrinsic-height board layout.
  Widget _feed() {
    return BlocBuilder<CardBloc, CardState>(
      builder: (context, state) {
        final cells = _visibleCells(state.cells);
        final styles = UniversalPlatform.isMobile
            ? mobileBoardCardCellStyleMap(context, feed: true)
            : widget.styleConfiguration.cellStyleMap;
        Widget cell(CellMeta meta, {bool title = false}) {
          final field = widget.fieldController.getField(meta.fieldId);
          if (field == null) return const SizedBox.shrink();
          // Feed media previews contain only our read-only widgets and explicit
          // play buttons; native cell editors remain non-interactive.
          final interactiveMedia = field.fieldType == FieldType.Media &&
              widget.showFeedMedia;
          return ExcludeFocus(excluding: !interactiveMedia,
            child: IgnorePointer(ignoring: !interactiveMedia,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                if (!title)
                  Text(field.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: FeedUi.meta(context),),
                if (!title) const SizedBox(height: 3),
                if (field.fieldType == FieldType.Media && widget.showFeedMedia)
                  BlocProvider<MediaCellBloc>(
                    key: ValueKey(meta.fieldId),
                    create: (_) => MediaCellBloc(
                      cellController: makeCellController(
                        widget.cellBuilder.databaseController, meta.cellContext(),
                      ).as(),
                    )..add(const MediaCellEvent.initial()),
                    child: BlocBuilder<MediaCellBloc, MediaCellState>(
                      builder: (context, media) => _FeedMediaField(
                        key: ValueKey(meta.fieldId),
                        viewId: widget.viewId,
                        rowId: state.rowMeta.id,
                        fieldId: meta.fieldId,
                        files: media.files,
                        profile: media.userProfile ?? widget.userProfile,
                        expanded: widget.expandedFeedPreview,
                      ),
                    ),
                  )
                else
                  widget.cellBuilder.build(
                    cellContext: meta.cellContext(),
                    styleMap: styles,
                    hasNotes: title && !state.rowMeta.isDocumentEmpty,
                  ),
              ],
            ),
          ),);
        }
        final preview = _documentPreview(state.rowMeta);
        final theme = Theme.of(context);
        final ordinaryProperties = cells.skip(1).where((meta) =>
          widget.fieldController.getField(meta.fieldId)?.fieldType != FieldType.Media,).toList();
        final mediaProperties = cells.skip(1).where((meta) =>
          widget.fieldController.getField(meta.fieldId)?.fieldType == FieldType.Media,).toList();
        return Padding(
          padding: widget.styleConfiguration.cardPadding,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (cells.isNotEmpty)
                Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Expanded(child: widget.feedOnOpen == null
                    ? cell(cells.first, title: true)
                    : InkWell(
                        borderRadius: BorderRadius.circular(4),
                        onTap: widget.feedOnOpen,
                        child: Padding(padding: const EdgeInsets.symmetric(vertical: 4),
                          child: cell(cells.first, title: true),),
                      ),),
                  if (widget.feedOnOpen != null)
                    FeedIconButton(
                      tooltip: 'databaseFeed.openPost'.tr(),
                      onPressed: widget.feedOnOpen,
                      icon: Icons.open_in_new,
                    ),
                ],),
              if (ordinaryProperties.isNotEmpty) ...[
                const SizedBox(height: 8),
                if (widget.feedCompactProperties)
                  LayoutBuilder(builder: (context, constraints) {
                    final available = constraints.maxWidth;
                    final columns = available >= 580 ? 3 : available >= 320 ? 2 : 1;
                    final width = ((available - (columns - 1) * 12) / columns)
                      .clamp(0.0, available).toDouble();
                    return Wrap(spacing: 12, runSpacing: 10, children: [
                      for (final meta in ordinaryProperties)
                        SizedBox(width: width, child: cell(meta)),
                    ],);
                  },)
                else
                  for (final meta in ordinaryProperties)
                    Padding(padding: const EdgeInsets.only(bottom: 8), child: cell(meta)),
              ],
              if (widget.showCover && state.rowMeta.cover.data.isNotEmpty) ...[
                const SizedBox(height: 8),
                if (state.rowMeta.cover.coverType == CoverTypePB.FileCover)
                  FeedMediaImage(
                    url: state.rowMeta.cover.data,
                    uploadType: state.rowMeta.cover.uploadType,
                    userProfile: widget.userProfile,
                    height: 180,
                  )
                else
                  CardCover(cover: state.rowMeta.cover, userProfile: widget.userProfile),
              ],
              if (preview != null) ...[
                const SizedBox(height: 8),
                preview,
              ],
              for (final meta in mediaProperties) ...[
                const SizedBox(height: 12),
                cell(meta),
              ],
              const SizedBox(height: 12),
              Divider(height: 1, color: theme.dividerColor),
              Wrap(spacing: 6, runSpacing: 4, children: [
                if (widget.feedToggleDiscussion != null)
                  FeedAction(
                    onPressed: widget.feedToggleDiscussion,
                    icon: widget.feedDiscussionExpanded
                      ? Icons.chat_bubble : Icons.chat_bubble_outline,
                    selected: widget.feedDiscussionExpanded,
                    label: (widget.feedDiscussionExpanded
                      ? 'databaseFeed.hideDiscussion' : 'rowComments.title').tr(),
                  )
                else
                  RowCommentButton(viewId: widget.viewId, rowId: state.rowMeta.id),
                if (widget.feedOnRead != null && !state.rowMeta.isDocumentEmpty)
                  FeedAction(
                    onPressed: widget.feedOnRead,
                    icon: Icons.article_outlined,
                    label: 'databaseFeed.readPost'.tr(),
                  ),
              ],),
              if (widget.feedDiscussionExpanded && widget.feedToggleDiscussion != null)
                RowCommentsPanel(
                  key: ValueKey((widget.viewId, state.rowMeta.id)),
                  viewId: widget.viewId, rowId: state.rowMeta.id,
                  inline: true, onClose: widget.feedToggleDiscussion,
                ),
            ],
          ),
        );
      },
    );
  }

  Widget _mobile() {
    return BlocBuilder<CardBloc, CardState>(
      builder: (context, state) {
        return MobileRowCardTapTarget(
          onTap: () => widget.onTap(context),
          child: MobileCardContent(
            userProfile: widget.userProfile,
            rowMeta: state.rowMeta,
            cellBuilder: widget.cellBuilder,
            styleConfiguration: widget.styleConfiguration,
            cells: _visibleCells(state.cells),
            showCover: widget.showCover,
            compactDocumentPreview: widget.compactDocumentPreview,
            documentPreview: _documentPreview(state.rowMeta),
          ),
        );
      },
    );
  }

  Widget _desktop() {
    final accessories = widget.styleConfiguration.showAccessory
        ? const <CardAccessory>[
            EditCardAccessory(),
            MoreCardOptionsAccessory(),
          ]
        : null;
    return AppFlowyPopover(
      controller: popoverController,
      triggerActions: PopoverTriggerFlags.none,
      constraints: BoxConstraints.loose(const Size(140, 200)),
      direction: PopoverDirection.rightWithCenterAligned,
      popupBuilder: (_) => RowActionMenu.board(
        viewId: _cardBloc.viewId,
        rowId: _cardBloc.rowController.rowId,
        groupId: widget.groupId,
      ),
      child: Builder(
        builder: (context) {
          return RowCardContainer(
            buildAccessoryWhen: () =>
                !context.watch<CardBloc>().state.isEditing,
            accessories: accessories ?? [],
            openAccessory: _handleOpenAccessory,
            onTap: widget.onTap,
            onShiftTap: widget.onShiftTap,
            child: BlocBuilder<CardBloc, CardState>(
              builder: (context, state) {
                return _CardContent(
                  rowMeta: state.rowMeta,
                  cellBuilder: widget.cellBuilder,
                  styleConfiguration: widget.styleConfiguration,
                  cells: _visibleCells(state.cells),
                  userProfile: widget.userProfile,
                  isCompact: widget.isCompact,
                  showCover: widget.showCover,
                  compactDocumentPreview: widget.compactDocumentPreview,
                  documentPreview: _documentPreview(state.rowMeta),
                );
              },
            ),
          );
        },
      ),
    );
  }

  Widget? _documentPreview(RowMetaPB rowMeta) {
    if (!widget.showDocumentPreview) return null;
    return RowDocumentPreview(
      key: ValueKey(
        '${widget.viewId}-${rowMeta.id}-${rowMeta.documentId}-${widget.documentPreviewRevision}',
      ),
      viewId: widget.viewId,
      rowMeta: rowMeta,
      feedMode: widget.feedMode,
      compact: widget.compactDocumentPreview,
      galleryImagePreview: widget.galleryImagePreview,
      expanded: widget.expandedFeedPreview,
      userProfile: widget.userProfile,
      showMedia: widget.showFeedMedia,
    );
  }

  void _handleOpenAccessory(AccessoryType newAccessoryType) {
    switch (newAccessoryType) {
      case AccessoryType.edit:
        widget.onStartEditing();
        break;
      case AccessoryType.more:
        popoverController.show();
        break;
    }
  }

  List<CellMeta> _visibleCells(List<CellMeta> cells) {
    final visiblePropertyIds = widget.visiblePropertyIds;
    if (visiblePropertyIds == null) return cells;

    // The first cell is the page title and remains visible in every card.
    return cells
        .whereIndexed(
          (index, cell) =>
              index == 0 || visiblePropertyIds.contains(cell.fieldId),
        )
        .toList();
  }
}

bool _samePropertySelection(Set<String>? first, Set<String>? second) {
  if (first == null || second == null) return first == null && second == null;
  return first.length == second.length && first.containsAll(second);
}

class _CardContent extends StatelessWidget {
  const _CardContent({
    required this.rowMeta,
    required this.cellBuilder,
    required this.cells,
    required this.styleConfiguration,
    this.userProfile,
    this.isCompact = false,
    required this.showCover,
    this.compactDocumentPreview = false,
    this.documentPreview,
  });

  final RowMetaPB rowMeta;
  final CardCellBuilder cellBuilder;
  final List<CellMeta> cells;
  final RowCardStyleConfiguration styleConfiguration;
  final UserProfilePB? userProfile;
  final bool isCompact;
  final bool showCover;
  final bool compactDocumentPreview;
  final Widget? documentPreview;

  @override
  Widget build(BuildContext context) {
    final cells = _makeCells(context, rowMeta, this.cells);
    final child = Column(
      mainAxisAlignment: MainAxisAlignment.center,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (!compactDocumentPreview && documentPreview != null)
          documentPreview!
        else if (!compactDocumentPreview && showCover)
          CardCover(
            cover: rowMeta.cover,
            userProfile: userProfile,
            isCompact: isCompact,
          ),
        if (compactDocumentPreview &&
            showCover &&
            rowMeta.cover.data.isNotEmpty)
          CardCover(
            cover: rowMeta.cover,
            userProfile: userProfile,
            isCompact: true,
          ),
        Padding(
          padding: styleConfiguration.cardPadding,
          child: Column(
            children: compactDocumentPreview ? cells.take(1).toList() : cells,
          ),
        ),
        if (compactDocumentPreview && documentPreview != null) documentPreview!,
        if (compactDocumentPreview && cells.length > 1)
          Padding(
            padding: styleConfiguration.cardPadding,
            child: Column(children: cells.skip(1).toList()),
          ),
      ],
    );
    return styleConfiguration.hoverStyle == null
        ? child
        : FlowyHover(
            style: styleConfiguration.hoverStyle,
            buildWhenOnHover: () => !context.read<CardBloc>().state.isEditing,
            child: child,
          );
  }

  List<Widget> _makeCells(
    BuildContext context,
    RowMetaPB rowMeta,
    List<CellMeta> cells,
  ) {
    return cells
        .mapIndexed(
          (int index, CellMeta cellMeta) => _CardContentCell(
            cellBuilder: cellBuilder,
            cellMeta: cellMeta,
            rowMeta: rowMeta,
            isTitle: index == 0,
            styleMap: styleConfiguration.cellStyleMap,
          ),
        )
        .toList();
  }
}

class _CardContentCell extends StatefulWidget {
  const _CardContentCell({
    required this.cellBuilder,
    required this.cellMeta,
    required this.rowMeta,
    required this.isTitle,
    required this.styleMap,
  });

  final CellMeta cellMeta;
  final RowMetaPB rowMeta;
  final CardCellBuilder cellBuilder;
  final CardCellStyleMap styleMap;
  final bool isTitle;

  @override
  State<_CardContentCell> createState() => _CardContentCellState();
}

class _CardContentCellState extends State<_CardContentCell> {
  late final EditableCardNotifier? cellNotifier;

  @override
  void initState() {
    super.initState();
    cellNotifier = widget.isTitle ? EditableCardNotifier() : null;
    cellNotifier?.isCellEditing.addListener(listener);
  }

  void listener() {
    final isEditing = cellNotifier!.isCellEditing.value;
    context.read<CardBloc>().add(CardEvent.setIsEditing(isEditing));
  }

  @override
  void dispose() {
    cellNotifier?.isCellEditing.removeListener(listener);
    cellNotifier?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return BlocListener<CardBloc, CardState>(
      listenWhen: (previous, current) =>
          previous.isEditing != current.isEditing,
      listener: (context, state) {
        cellNotifier?.isCellEditing.value = state.isEditing;
      },
      child: widget.cellBuilder.build(
        cellContext: widget.cellMeta.cellContext(),
        styleMap: widget.styleMap,
        cellNotifier: cellNotifier,
        hasNotes: !widget.rowMeta.isDocumentEmpty,
      ),
    );
  }
}

class CardCover extends StatelessWidget {
  const CardCover({
    super.key,
    this.cover,
    this.userProfile,
    this.isCompact = false,
  });

  final RowCoverPB? cover;
  final UserProfilePB? userProfile;
  final bool isCompact;

  @override
  Widget build(BuildContext context) {
    if (cover == null ||
        cover!.data.isEmpty ||
        cover!.uploadType == FileUploadTypePB.CloudFile &&
            userProfile == null) {
      return const SizedBox.shrink();
    }

    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        borderRadius: const BorderRadius.only(
          topLeft: Radius.circular(4),
          topRight: Radius.circular(4),
        ),
        color: Theme.of(context).cardColor,
      ),
      child: Row(
        children: [
          Expanded(child: _renderCover(context, cover!)),
        ],
      ),
    );
  }

  Widget _renderCover(BuildContext context, RowCoverPB cover) {
    final height = isCompact ? 50.0 : 100.0;

    if (cover.coverType == CoverTypePB.FileCover) {
      return SizedBox(
        height: height,
        width: double.infinity,
        child: AFImage(
          url: cover.data,
          uploadType: cover.uploadType,
          userProfile: userProfile,
        ),
      );
    }

    if (cover.coverType == CoverTypePB.AssetCover) {
      return SizedBox(
        height: height,
        width: double.infinity,
        child: Image.asset(
          PageStyleCoverImageType.builtInImagePath(cover.data),
          fit: BoxFit.cover,
        ),
      );
    }

    if (cover.coverType == CoverTypePB.ColorCover) {
      final color = FlowyTint.fromId(cover.data)?.color(context) ??
          cover.data.tryToColor();
      return Container(
        height: height,
        width: double.infinity,
        color: color,
      );
    }

    if (cover.coverType == CoverTypePB.GradientCover) {
      return Container(
        height: height,
        width: double.infinity,
        decoration: BoxDecoration(
          gradient: FlowyGradientColor.fromId(cover.data).linear,
        ),
      );
    }

    return const SizedBox.shrink();
  }
}

class EditCardAccessory extends StatelessWidget with CardAccessory {
  const EditCardAccessory({super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(3.0),
      child: FlowySvg(
        FlowySvgs.edit_s,
        color: Theme.of(context).hintColor,
      ),
    );
  }

  @override
  AccessoryType get type => AccessoryType.edit;
}

class MoreCardOptionsAccessory extends StatelessWidget with CardAccessory {
  const MoreCardOptionsAccessory({super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(3.0),
      child: FlowySvg(
        FlowySvgs.three_dots_s,
        color: Theme.of(context).hintColor,
      ),
    );
  }

  @override
  AccessoryType get type => AccessoryType.more;
}

class RowCardStyleConfiguration {
  const RowCardStyleConfiguration({
    required this.cellStyleMap,
    this.showAccessory = true,
    this.cardPadding = const EdgeInsets.all(4),
    this.hoverStyle,
  });

  final CardCellStyleMap cellStyleMap;
  final bool showAccessory;
  final EdgeInsets cardPadding;
  final HoverStyle? hoverStyle;
}

class _FeedMediaField extends StatefulWidget {
  const _FeedMediaField({
    super.key,
    required this.viewId,
    required this.rowId,
    required this.fieldId,
    required this.files,
    required this.profile,
    required this.expanded,
  });

  final String viewId;
  final String rowId;
  final String fieldId;
  final List<MediaFilePB> files;
  final UserProfilePB? profile;
  final bool expanded;

  @override
  State<_FeedMediaField> createState() => _FeedMediaFieldState();
}

class _FeedMediaFieldState extends State<_FeedMediaField> {
  static const _pageSize = 6;
  int _page = 0;

  @override
  void didUpdateWidget(covariant _FeedMediaField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.rowId != oldWidget.rowId || widget.fieldId != oldWidget.fieldId) _page = 0;
    final last = widget.files.isEmpty ? 0 : (widget.files.length - 1) ~/ _pageSize;
    if (_page > last) _page = last;
  }

  @override
  Widget build(BuildContext context) {
    final files = widget.expanded
        ? widget.files.skip(_page * _pageSize).take(_pageSize)
        : widget.files.take(2);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final file in files)
          Padding(
            key: ValueKey(file.id),
            padding: const EdgeInsets.only(top: 6),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (file.fileType == MediaFileTypePB.Image)
                  FeedMediaImage(
                    url: file.url,
                    uploadType: file.uploadType,
                    userProfile: widget.profile,
                    height: widget.expanded ? 220 : 120,
                  ),
                if (file.fileType != MediaFileTypePB.Image || widget.expanded)
                  FeedAttachment(
                    viewId: widget.viewId,
                    rowId: widget.rowId,
                    name: file.name,
                    url: file.url,
                    uploadType: file.uploadType,
                    userProfile: widget.profile,
                    interactive: widget.expanded,
                    playbackFieldId: widget.fieldId,
                    playbackFileId: file.id,
                    playbackKind: switch (file.fileType) {
                      MediaFileTypePB.Video => FeedPlaybackKind.video,
                      MediaFileTypePB.Audio => FeedPlaybackKind.audio,
                      MediaFileTypePB.Other || MediaFileTypePB.Link => FeedPlaybackRequest.infer(file.name, file.url),
                      _ => null,
                    },
                    icon: switch (file.fileType) {
                      MediaFileTypePB.Image => Icons.image_outlined,
                      MediaFileTypePB.Video => Icons.video_file_outlined,
                      MediaFileTypePB.Audio => Icons.audio_file_outlined,
                      _ => Icons.attach_file,
                    },
                  ),
              ],
            ),
          ),
        if (widget.expanded && widget.files.length > _pageSize)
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
              onPressed: (_page + 1) * _pageSize >= widget.files.length
                  ? null : () => setState(() => _page++),
              icon: const Icon(Icons.arrow_forward),
            ),
          ],)
        else if (!widget.expanded && widget.files.length > 2)
          Text('databaseFeed.moreContent'.tr()),
      ],
    );
  }
}
