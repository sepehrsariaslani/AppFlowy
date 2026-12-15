import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'dart:async';

import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/tab_bar/tab_bar_view.dart';
import 'package:appflowy/plugins/database_document/database_document_plugin.dart';
import 'package:appflowy/startup/plugin/plugin.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/workspace/application/tabs/tabs_bloc.dart';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/mobile/presentation/database/card/card_detail/mobile_card_detail_screen.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/row/row_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/feed_load_more_button.dart';
import 'package:appflowy/plugins/database/widgets/card/card.dart';
import 'package:appflowy/plugins/database/widgets/card/feed_ui.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_builder.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_style_maps/desktop_board_card_cell_style.dart';
import 'package:appflowy/plugins/database/widgets/row/row_detail.dart';
import 'package:appflowy/plugins/database/widgets/setting/field_visibility_extension.dart';
import 'package:appflowy/shared/flowy_error_page.dart';
import 'package:appflowy/workspace/application/action_navigation/action_navigation_bloc.dart';
import 'package:appflowy/workspace/application/action_navigation/navigation_action.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-error/code.pbenum.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:universal_platform/universal_platform.dart';

/// Feed is a real linked Grid view, not a copied database or local snapshot.
/// Native field settings, filters, sorts and row notifications remain in use.
class FeedPage extends StatefulWidget {
  const FeedPage({
    super.key,
    required this.view,
    required this.databaseController,
    this.initialRowId,
    this.shrinkWrap = false,
  });

  final ViewPB view;
  final DatabaseController databaseController;
  final String? initialRowId;
  final bool shrinkWrap;

  @override
  State<FeedPage> createState() => _FeedPageState();
}

class _FeedAccess {
  const _FeedAccess(this.view, this.editable);

  final ViewPB view;
  final bool editable;

  static Future<_FeedAccess?> read(String viewId) async {
    try {
      final result = await ViewBackendService.getView(viewId);
      final view = result.fold((value) => value, (_) => null);
      if (view == null || !isFeedDatabaseView(view)) return null;
      final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
        viewId, failOnLookupError: true,
      );
      final level = access.fold((value) => value, (_) => null);
      if (level == null) return null;
      // Comment-only is not write permission; fail closed for write actions.
      final editable = !view.isLocked &&
          (level == ShareAccessLevel.fullAccess ||
              level == ShareAccessLevel.readAndWrite);
      return _FeedAccess(view, editable);
    } catch (_) {
      return null;
    }
  }
}

class _FeedPageState extends State<FeedPage> {
  GridBloc? _grid;
  late final ViewListener _listener = ViewListener(viewId: widget.view.id);
  Timer? _timer;
  _FeedAccess? _access;
  bool _checking = true;
  bool _refreshing = false;
  bool _pending = false;
  bool _trashed = false;
  bool _opening = false;
  bool _didOpenInitial = false;
  bool _reloading = false;
  int _requestedVisibleRows = 0;
  int _revision = 0;
  int _accessGeneration = 0;
  String? _discussionRowId;
  RowMetaPB? _sideRow;
  double _sideWidth = 480;
  final ScrollController _feedScroll = ScrollController();

  @override
  void initState() {
    super.initState();
    _listener.start(
      onViewUpdated: (_) => unawaited(_refreshAccess()),
      onViewDeleted: (_) => _invalidate(trashed: true),
      onViewMoveToTrash: (_) => _invalidate(trashed: true),
      onViewRestored: (_) {
        _trashed = false;
        unawaited(_refreshAccess());
      },
    );
    _timer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (!_refreshing) unawaited(_refreshAccess());
    });
    unawaited(_refreshAccess());
  }

  GridBloc _newGrid() => GridBloc(
    view: widget.view,
    databaseController: widget.databaseController,
    shrinkWrapped: widget.shrinkWrap,
  )..add(const GridEvent.initial());

  void _invalidate({bool trashed = false}) {
    if (!mounted) return;
    _accessGeneration++;
    _trashed = _trashed || trashed;
    _pending = false;
    final old = _grid;
    setState(() {
      _access = null;
      _checking = false;
      _grid = null;
      _discussionRowId = null;
      _sideRow = null;
    });
    if (old != null) unawaited(old.close());
  }

  Future<void> _refreshAccess() async {
    if (!mounted || _trashed) return;
    if (_refreshing) {
      _pending = true;
      return;
    }
    _refreshing = true;
    final generation = ++_accessGeneration;
    try {
      final access = await _FeedAccess.read(widget.view.id);
      if (!mounted || generation != _accessGeneration) return;
      if (access == null) {
        _invalidate();
        return;
      }
      setState(() {
        _access = access;
        _checking = false;
        if (FeedViewSettings.fromExtra(access.view.extra).openMode != FeedOpenMode.side) {
          _sideRow = null;
        }
        if (_grid == null) {
          _requestedVisibleRows = 0;
          _grid = _newGrid();
        }
      });
    } finally {
      _refreshing = false;
      if (_pending && mounted) {
        _pending = false;
        unawaited(_refreshAccess());
      }
    }
  }

  Future<void> _reload() async {
    if (_reloading) return;
    setState(() => _reloading = true);
    try {
      final access = await _FeedAccess.read(widget.view.id);
      if (!mounted) return;
      if (access == null || _trashed) {
        _invalidate();
        return;
      }
      setState(() => _access = access);
      final result = await widget.databaseController.open();
      if (!mounted || _trashed || _access == null) return;
      if (result.isFailure) {
        _message('databaseFeed.refreshFailed');
      } else {
        // Refresh mounted document previews, not every document in the database.
        setState(() => _revision++);
      }
    } catch (_) {
      if (mounted) _message('databaseFeed.refreshFailed');
    } finally {
      if (mounted) setState(() => _reloading = false);
    }
  }

  Future<void> _retryGrid() async {
    final old = _grid;
    if (old == null || _reloading) return;
    setState(() {
      _grid = null;
      _checking = true;
    });
    await old.close();
    if (mounted) await _refreshAccess();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _feedScroll.dispose();
    unawaited(_listener.stop());
    final grid = _grid;
    if (grid != null) unawaited(grid.close());
    super.dispose();
  }

  void _message(String key) {
    if (!mounted) return;
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(
      SnackBar(content: Text(key.tr())),
    );
  }

  @override
  Widget build(BuildContext context) => Theme(
    data: FeedUi.theme(context), child: Builder(builder: _buildContent),
  );

  Widget _buildContent(BuildContext context) {
    if (_checking) {
      return const Center(child: CircularProgressIndicator.adaptive());
    }
    final grid = _grid;
    if (_access == null || grid == null) {
      return Center(child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text('databaseFeed.unavailable'.tr()),
          TextButton(
            onPressed: _trashed ? null : _refreshAccess,
            child: Text('databaseFeed.retry'.tr()),
          ),
        ],
      ),);
    }
    return BlocProvider<GridBloc>.value(
      value: grid,
      child: BlocListener<ActionNavigationBloc, ActionNavigationState>(
        listener: (context, state) {
          final action = state.action;
          if (action?.type == ActionType.openRow &&
              action?.objectId == widget.view.id) {
            final rowId = action!.arguments?[ActionArgumentKeys.rowId];
            if (rowId != null) unawaited(_openRow(context, rowId));
          }
        },
        child: BlocConsumer<GridBloc, GridState>(
          listener: (context, state) {
            if (state.openRowDetail && state.createdRow != null) {
              final id = state.createdRow!.id;
              grid.add(const GridEvent.resetCreatedRow());
              WidgetsBinding.instance.addPostFrameCallback((_) {
                if (mounted && context.mounted) unawaited(_openRow(context, id, forceCenter: true));
              });
            }
          },
          builder: (context, state) => state.loadingState.map(
            idle: (_) => const SizedBox.shrink(),
            loading: (_) => const Center(child: CircularProgressIndicator.adaptive()),
            finish: (result) => result.successOrFail.fold(
              (_) => _buildFeed(context, state, grid),
              (error) => Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  AppFlowyErrorPage(error: error),
                  TextButton(onPressed: _retryGrid,
                    child: Text('databaseFeed.retry'.tr()),),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildFeed(BuildContext context, GridState state, GridBloc grid) {
    if (!_didOpenInitial && widget.initialRowId != null) {
      _didOpenInitial = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && context.mounted) {
          unawaited(_openRow(context, widget.initialRowId!));
        }
      });
    }
    final access = _access!;
    final settings = FeedViewSettings.fromExtra(access.view.extra);
    final rows = state.rowInfos.take(state.visibleRows).toList();
    final remainingRows = state.rowInfos.length - rows.length;
    final more = remainingRows > 0;
    final list = ListView.separated(
      key: PageStorageKey('feed-scroll-${widget.view.id}'),
      controller: widget.shrinkWrap ? null : _feedScroll,
      padding: const EdgeInsetsDirectional.fromSTEB(FeedUi.gutter, FeedUi.gutter, FeedUi.gutter, 32),
      shrinkWrap: widget.shrinkWrap,
      physics: widget.shrinkWrap ? const NeverScrollableScrollPhysics() : null,
      itemCount: rows.length + (more ? 1 : 0) + (rows.isEmpty ? 1 : 0),
      separatorBuilder: (_, __) => const SizedBox(height: FeedUi.cardGap),
      itemBuilder: (context, index) {
        if (rows.isEmpty) {
          return Center(
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 40, horizontal: 16),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Icon(Icons.dynamic_feed_outlined, size: 32,
                  color: Theme.of(context).colorScheme.onSurfaceVariant,),
                const SizedBox(height: 12),
                Text('databaseFeed.empty'.tr(), textAlign: TextAlign.center,
                  style: FeedUi.body(context),),
                if (access.editable) ...[
                  const SizedBox(height: 12),
                  FeedAction(label: 'databaseFeed.newPost'.tr(),
                    icon: Icons.add, onPressed: _createRow, primary: true,),
                ],
              ],),
            ),
          );
        }
        if (index == rows.length) {
          return Center(
            child: FeedLoadMoreButton(
              remainingRows: remainingRows,
              onPressed: () => grid.add(const GridEvent.loadMoreRows()),
            ),
          );
        }
        final row = grid.rowCache.getRow(rows[index].rowId)?.rowMeta;
        if (row == null) return const SizedBox.shrink();
        return Align(
          key: ValueKey(row.id),
          alignment: AlignmentDirectional.topCenter,
          child: ConstrainedBox(
            constraints: BoxConstraints(maxWidth:
              (context.watch<DatabasePluginWidgetBuilderSize?>()?.fullWidth ?? !widget.shrinkWrap)
                  ? double.infinity
                  : settings.cardWidth == FeedCardWidth.wide ? FeedUi.wideWidth : FeedUi.readingWidth,),
            child: Material(
              color: Theme.of(context).colorScheme.surface,
              shape: RoundedRectangleBorder(
                side: BorderSide(color: _sideRow?.id == row.id
                  ? Theme.of(context).colorScheme.primary : Theme.of(context).dividerColor,),
                borderRadius: BorderRadius.circular(FeedUi.radius),
              ),
              clipBehavior: Clip.antiAlias,
              child: SizedBox(
                width: double.infinity,
                child: _card(context, row, settings, grid),
              ),
            ),
          ),
        );
      },
    );
    final scrollList = widget.shrinkWrap ? list : NotificationListener<ScrollNotification>(
      onNotification: (notification) {
        if (notification.depth == 0 && notification.metrics.extentAfter < 480 &&
            more && state.visibleRows > _requestedVisibleRows && !grid.isClosed) {
          _requestedVisibleRows = state.visibleRows;
          grid.add(const GridEvent.loadMoreRows());
        }
        return false;
      },
      child: list,
    );
    final side = _sideRow;
    final feed = Column(
      mainAxisSize: widget.shrinkWrap ? MainAxisSize.min : MainAxisSize.max,
      children: [
        Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(12, 4, 12, 4),
          child: LayoutBuilder(builder: (context, constraints) {
            final narrow = constraints.maxWidth < 390;
            return Row(children: [
              Icon(Icons.dynamic_feed_outlined, size: FeedUi.iconSize,
                color: Theme.of(context).colorScheme.onSurfaceVariant,),
              const SizedBox(width: 6),
              Expanded(child: Text(access.view.name.isEmpty
                  ? 'databaseFeed.name'.tr() : access.view.name,
                maxLines: 1, overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.titleSmall,),),
              if (!narrow) ...[
                Text('databaseFeed.postCount'.tr(args: ['${state.rowInfos.length}']),
                  style: FeedUi.meta(context),),
                const SizedBox(width: 8),
              ],
              FeedIconButton(tooltip: 'databaseFeed.refresh'.tr(),
                icon: Icons.refresh, onPressed: _reloading ? null : _reload,),
              FeedIconButton(tooltip: 'databaseFeed.settings'.tr(),
                icon: Icons.tune, onPressed: () => _openSettings(context),),
              if (access.editable) ...[
                const SizedBox(width: 6),
                if (narrow)
                  FeedIconButton(tooltip: 'databaseFeed.newPost'.tr(),
                    icon: Icons.add, onPressed: _createRow,)
                else
                  FeedAction(label: 'databaseFeed.newPost'.tr(),
                    icon: Icons.add, onPressed: _createRow, primary: true,),
              ],
            ],);
          },),
        ),
        const Divider(height: 1),
        if (_reloading) const LinearProgressIndicator(minHeight: 2),
        if (widget.shrinkWrap) scrollList else Expanded(child: scrollList),
      ],
    );
    if (widget.shrinkWrap || UniversalPlatform.isMobile) return feed;
    // A stable list subtree preserves scrolling and mounted card state
    // across opening, resizing and closing the nonmodal reader.
    return LayoutBuilder(builder: (context, constraints) {
      final width = constraints.maxWidth;
      final open = side != null && settings.openMode == FeedOpenMode.side;
      final split = open && width.isFinite && width >= 760;
      final actualWidth = !open ? 0.0 : split
        ? _sideWidth.clamp(340.0, (width - 368).clamp(340.0, 800.0)).toDouble()
        : width;
      final selectedIndex = side == null ? -1 :
        state.rowInfos.indexWhere((info) => info.rowId == side.id);
      void move(int delta) {
        final index = selectedIndex + delta;
        if (selectedIndex < 0 || index < 0 || index >= state.rowInfos.length) return;
        unawaited(_openRow(context, state.rowInfos[index].rowId));
      }
      return Stack(fit: StackFit.expand, children: [
        PositionedDirectional(
          key: const ValueKey('feed-list-pane'),
          start: 0, end: split ? actualWidth + 8 : 0, top: 0, bottom: 0,
          child: Offstage(offstage: open && !split,
            child: TickerMode(enabled: !open || split, child: feed),),
        ),
        if (split)
          PositionedDirectional(
            end: actualWidth, top: 0, bottom: 0, width: 8,
            child: MouseRegion(
              cursor: SystemMouseCursors.resizeColumn,
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onHorizontalDragUpdate: (event) {
                  final rtl = Directionality.of(context) == TextDirection.rtl;
                  final next = actualWidth + (rtl ? event.delta.dx : -event.delta.dx);
                  setState(() => _sideWidth = next.clamp(340.0, 800.0).toDouble());
                },
                child: Center(child: Container(
                  width: 1, color: Theme.of(context).dividerColor,
                ),),
              ),
            ),
          ),
        if (open)
          PositionedDirectional(
            end: 0, top: 0, bottom: 0, width: actualWidth,
            child: Material(
              color: Theme.of(context).colorScheme.surface,
              child: _FeedReadOnlyDialog(
                key: ValueKey((widget.view.id, side.id, side.documentId)),
                viewId: widget.view.id,
                rowId: side.id,
                documentId: side.documentId,
                openMode: FeedOpenMode.side,
                embedded: true,
                onClose: () => setState(() => _sideRow = null),
                onPrevious: selectedIndex > 0 ? () => move(-1) : null,
                onNext: selectedIndex >= 0 && selectedIndex + 1 < state.rowInfos.length
                  ? () => move(1) : null,
                onEdit: access.editable ? () => unawaited(
                  _openRow(context, side.id, forceCenter: true),
                ) : null,
                childBuilder: (context, latestRow) => grid.isClosed
                  ? Center(child: Text('databaseFeed.unavailable'.tr()))
                  : _card(context, latestRow, settings, grid, expanded: true),
              ),
            ),
          ),
      ],);
    },);
  }

  Widget _card(BuildContext context, RowMetaPB row, FeedViewSettings settings,
      GridBloc grid, {bool expanded = false,}) {
    final controller = widget.databaseController;
    return RowCard(
      key: ValueKey(row.id),
      fieldController: controller.fieldController,
      rowMeta: row,
      viewId: widget.view.id,
      rowCache: grid.rowCache,
      isEditing: false,
      cellBuilder: CardCellBuilder(databaseController: controller),
      onTap: (_) {},
      onStartEditing: () {},
      onEndEditing: () {},
      styleConfiguration: RowCardStyleConfiguration(
        cellStyleMap: desktopBoardCardCellStyleMap(context, feed: true),
        showAccessory: false,
        cardPadding: EdgeInsets.all(UniversalPlatform.isMobile ? FeedUi.mobilePadding : FeedUi.cardPadding),
      ),
      userProfile: grid.userProfile,
      showCover: settings.showCover || expanded,
      showFeedMedia: settings.showMedia || expanded,
      showDocumentPreview: settings.showContent || expanded,
      documentPreviewRevision: _revision,
      feedMode: true,
      expandedFeedPreview: expanded,
      feedCompactProperties: settings.propertyLayout == FeedPropertyLayout.compact,
      visiblePropertyIds: settings.visiblePropertyIds,
      feedOnOpen: expanded ? null : () => unawaited(_openRow(context, row.id)),
      feedOnRead: expanded ? null : () => unawaited(_openRow(context, row.id, readOnly: true)),
      feedDiscussionExpanded: !expanded && _discussionRowId == row.id,
      feedToggleDiscussion: expanded ? null : () {
        if (mounted) {
          setState(() {
            _discussionRowId = _discussionRowId == row.id ? null : row.id;
          });
        }
      },
    );
  }

  Future<void> _createRow() async {
    final access = await _FeedAccess.read(widget.view.id);
    if (!mounted) return;
    if (access?.editable != true || _trashed) {
      _message('databaseFeed.readOnly');
      return;
    }
    _grid?.add(const GridEvent.createRow(openRowDetail: true));
  }

  Future<void> _openRow(BuildContext cardContext, String rowId, {
    bool readOnly = false, bool forceCenter = false,
  }) async {
    if (_opening) return;
    _opening = true;
    try {
      final access = await _FeedAccess.read(widget.view.id);
      if (!mounted || !cardContext.mounted) return;
      if (access == null || _trashed) {
        _invalidate();
        return;
      }
      final result = await RowBackendService(viewId: widget.view.id).getRowMeta(rowId);
      final row = result.fold((value) => value, (_) => null);
      if (!mounted || !cardContext.mounted || _trashed) return;
      final grid = _grid;
      if (row == null || grid == null) {
        _message('databaseFeed.unavailable');
        return;
      }
      // Native row editors may create missing documents and edit fields.
      // Do not open those editors for read-only/comment-only users.
      final mode = forceCenter ? FeedOpenMode.center :
          FeedViewSettings.fromExtra(access.view.extra).openMode;
      if (mode == FeedOpenMode.side && !UniversalPlatform.isMobile && !widget.shrinkWrap) {
        setState(() => _sideRow = row);
        return;
      }
      var canEdit = access.editable && !readOnly;
      if (canEdit && row.documentId.isNotEmpty) {
        final document = await ViewBackendService.getView(row.documentId);
        canEdit = document.fold(
          (view) => !view.isLocked,
          (error) => row.isDocumentEmpty && error.code == ErrorCode.RecordNotFound,
        );
        if (canEdit && !document.isFailure) {
          final level = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
            row.documentId, failOnLookupError: true,);
          canEdit = level.fold(
            (value) => value == ShareAccessLevel.fullAccess ||
              value == ShareAccessLevel.readAndWrite,
            (_) => false,
          );
        }
      }
      if (!mounted || !cardContext.mounted || _trashed || _grid != grid) return;
      if (!canEdit) {
        await showDialog<void>(
          context: cardContext,
          builder: (dialogContext) => _FeedReadOnlyDialog(
            viewId: widget.view.id,
            rowId: row.id,
            documentId: row.documentId,
            openMode: readOnly ? FeedOpenMode.center : mode,
            childBuilder: (context, latestRow) => grid.isClosed
                ? Text('databaseFeed.unavailable'.tr())
                : _card(context, latestRow, FeedViewSettings.fromExtra(access.view.extra),
                    grid, expanded: true,),
          ),
        );
      } else if (UniversalPlatform.isMobile) {

        await cardContext.push(
          MobileRowDetailPage.routeName,
          extra: {
            MobileRowDetailPage.argRowId: row.id,
            MobileRowDetailPage.argDatabaseController: widget.databaseController,
          },
        );
      } else if (mode == FeedOpenMode.fullPage && row.documentId.isNotEmpty &&
          !row.isDocumentEmpty) {
        final database = await DatabaseViewBackendService(viewId: widget.view.id).getDatabaseId();
        final databaseId = database.fold((value) => value, (_) => null);
        final fresh = await _FeedAccess.read(widget.view.id);
        final freshRowResult = await RowBackendService(viewId: widget.view.id).getRowMeta(row.id);
        final freshRow = freshRowResult.fold((value) => value, (_) => null);
        final document = await ViewBackendService.getView(row.documentId);
        final level = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
          row.documentId, failOnLookupError: true,);
        final writable = level.fold((value) => value == ShareAccessLevel.fullAccess ||
          value == ShareAccessLevel.readAndWrite, (_) => false,);
        if (!mounted || !cardContext.mounted || _trashed || databaseId == null ||
            fresh?.editable != true || freshRow?.documentId != row.documentId ||
            document.isFailure || document.fold((view) => view.isLocked, (_) => true) || !writable) {
          _message('databaseFeed.unavailable');
          return;
        }
        getIt<TabsBloc>().add(TabsEvent.openPlugin(
          plugin: DatabaseDocumentPlugin(
            data: DatabaseDocumentContext(
              view: widget.databaseController.view,
              databaseId: databaseId, rowId: row.id, documentId: row.documentId,
            ), pluginType: PluginType.databaseDocument,
          ), setLatest: false,
        ),);
      } else {
        await FlowyOverlay.show(
          context: cardContext,
          builder: (_) => BlocProvider.value(
            value: cardContext.read<UserWorkspaceBloc>(),
            child: RowDetailPage(
              databaseController: widget.databaseController,
              rowController: RowController(
                viewId: widget.view.id,
                rowMeta: row,
                rowCache: grid.rowCache,
              ),
              userProfile: grid.userProfile,
              sidePeek: mode == FeedOpenMode.side,
            ),
          ),
        );
      }
      if (mounted) {
        if (_sideRow?.id == row.id) {
          final latest = await RowBackendService(viewId: widget.view.id).getRowMeta(row.id);
          if (mounted && _sideRow?.id == row.id) {
            setState(() => _sideRow = latest.fold((value) => value, (_) => null));
          }
        }
        if (mounted) {
          setState(() => _revision++);
          unawaited(_refreshAccess());
        }
      }
    } catch (_) {
      if (mounted) _message('databaseFeed.unavailable');
    } finally {
      _opening = false;
    }
  }

  Future<void> _openSettings(BuildContext context) async {
    final access = await _FeedAccess.read(widget.view.id);
    if (!mounted || !context.mounted) return;
    if (access == null || _trashed) {
      _message('databaseFeed.unavailable');
      return;
    }
    await showDatabaseFeatureDialog<void>(
      context: context,
      builder: (_) => _FeedSettingsDialog(
        controller: widget.databaseController,
        initialView: access.view,
        editable: access.editable,
      ),
    );
    if (mounted) unawaited(_refreshAccess());
  }
}

/// A read-only reader is revalidated while it is open. It never creates a
/// document or mounts a writable editor or row action menu.
class _FeedReadOnlyDialog extends StatefulWidget {
  const _FeedReadOnlyDialog({
    required this.viewId,
    required this.rowId,
    required this.documentId,
    required this.childBuilder,
    required this.openMode,
    super.key,
    this.embedded = false,
    this.onClose,
    this.onEdit,
    this.onPrevious,
    this.onNext,
  });

  final String viewId;
  final String rowId;
  final String documentId;
  final Widget Function(BuildContext, RowMetaPB) childBuilder;
  final FeedOpenMode openMode;
  final bool embedded;
  final VoidCallback? onClose, onEdit, onPrevious, onNext;

  @override
  State<_FeedReadOnlyDialog> createState() => _FeedReadOnlyDialogState();
}

class _FeedReadOnlyDialogState extends State<_FeedReadOnlyDialog> {
  late final ViewListener _listener = ViewListener(viewId: widget.viewId);
  ViewListener? _documentListener;
  Timer? _timer;
  RowMetaPB? _row;
  bool _checking = true;
  bool _running = false;
  bool _invalidated = false;
  bool _editable = false;

  @override
  void initState() {
    super.initState();
    _listener.start(
      onViewUpdated: (_) => unawaited(_check()),
      onViewDeleted: (_) => _invalidate(),
      onViewMoveToTrash: (_) => _invalidate(),
    );
    if (widget.documentId.isNotEmpty) {
      _documentListener = ViewListener(viewId: widget.documentId)
        ..start(
          onViewDeleted: (_) => _invalidate(),
          onViewMoveToTrash: (_) => _invalidate(),
        );
    }
    _timer = Timer.periodic(const Duration(seconds: 15), (_) => unawaited(_check()));
    unawaited(_check());
  }

  void _invalidate() {
    if (!mounted) return;
    _invalidated = true;
    setState(() { _row = null; _checking = false; _editable = false; });
  }

  Future<void> _check() async {
    if (_running || _invalidated || !mounted) return;
    _running = true;
    RowMetaPB? row;
    var editable = false;
    try {
      final access = await _FeedAccess.read(widget.viewId);
      if (access != null) {
        final result = await RowBackendService(viewId: widget.viewId).getRowMeta(widget.rowId);
        row = result.fold((value) => value, (_) => null);
        if (row != null && row.documentId != widget.documentId) {
          // A reader is bound to the document it was opened for; a replaced
          // document must be opened again with a fresh access check.
          row = null;
        }
        if (row != null) {
          editable = access.editable;
          if (row.documentId.isNotEmpty) {
            final document = await ViewBackendService.getView(row.documentId);
            if (document.isFailure) {
              if (!row.isDocumentEmpty) row = null;
              editable = editable && row != null && document.fold(
                (_) => false, (error) => error.code == ErrorCode.RecordNotFound,
              );
            } else if (editable) {
              final level = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
                row.documentId, failOnLookupError: true,);
              editable = !document.fold((view) => view.isLocked, (_) => true) &&
                level.fold((value) => value == ShareAccessLevel.fullAccess ||
                  value == ShareAccessLevel.readAndWrite, (_) => false,);
            }
          }
        }
      }
    } catch (_) {
      row = null;
    } finally {
      _running = false;
    }
    if (mounted && !_invalidated) {
      setState(() { _row = row; _checking = false; _editable = row != null && editable; });
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    unawaited(_listener.stop());
    final doc = _documentListener;
    if (doc != null) unawaited(doc.stop());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final side = !UniversalPlatform.isMobile && widget.openMode == FeedOpenMode.side;
    final full = UniversalPlatform.isMobile || widget.openMode == FeedOpenMode.fullPage;
    final content = Column(children: [
          Padding(padding: const EdgeInsetsDirectional.fromSTEB(12, 6, 8, 6),
            child: Row(children: [
              if (widget.embedded) ...[
                FeedIconButton(tooltip: 'databaseFeed.previousPost'.tr(),
                  icon: Icons.arrow_upward, onPressed: widget.onPrevious,),
                FeedIconButton(tooltip: 'databaseFeed.nextPost'.tr(),
                  icon: Icons.arrow_downward, onPressed: widget.onNext,),
                const SizedBox(width: 4),
              ],
              Expanded(child: Text((widget.embedded ? 'databaseFeed.postPreview' :
                  'databaseFeed.readOnly').tr(),
                maxLines: 1, overflow: TextOverflow.ellipsis,
                style: FeedUi.meta(context),),),
              if (_editable && widget.onEdit != null)
                FeedAction(label: 'databaseFeed.editPost'.tr(),
                  icon: Icons.edit_outlined, onPressed: widget.onEdit,),
              FeedIconButton(tooltip: 'databaseFeed.close'.tr(),
                onPressed: widget.onClose ?? () => Navigator.pop(context), icon: Icons.close,),
            ],),),
          const Divider(height: 1),
          Expanded(child: _checking
            ? const Center(child: CircularProgressIndicator.adaptive())
            : _row == null
              ? Center(child: Text('databaseFeed.unavailable'.tr()))
              : SingleChildScrollView(child: widget.childBuilder(context, _row!)),),
        ],);
    if (widget.embedded) return content;
    return Dialog(
      alignment: side ? AlignmentDirectional.centerEnd.resolve(Directionality.of(context)) : null,
      insetPadding: side || full ? EdgeInsets.zero : const EdgeInsets.all(24),
      shape: side || full ? const RoundedRectangleBorder() :
        RoundedRectangleBorder(borderRadius: BorderRadius.circular(FeedUi.radius)),
      clipBehavior: Clip.antiAlias,
      child: SizedBox(
        width: full ? size.width : side ? (size.width * 0.55).clamp(360.0, 760.0).toDouble() : 720,
        height: side || full ? size.height * 0.94 : size.height * 0.78,
        child: content,
      ),
    );
  }
}

/// Uses native field visibility per view (not a device-local copy).
class _FeedSettingsDialog extends StatefulWidget {
  const _FeedSettingsDialog({required this.controller, required this.initialView, required this.editable});

  final DatabaseController controller;
  final ViewPB initialView;
  final bool editable;

  @override
  State<_FeedSettingsDialog> createState() => _FeedSettingsDialogState();
}

class _FeedSettingsDialogState extends State<_FeedSettingsDialog> {
  late FeedViewSettings _settings = FeedViewSettings.fromExtra(widget.initialView.extra);
  bool _saving = false;
  bool _failed = false;
  String _fieldQuery = '';
  bool get _disabled => _saving || !widget.editable;
  late final ViewListener _listener = ViewListener(viewId: widget.initialView.id);

  @override
  void initState() {
    super.initState();
    widget.controller.fieldController.addListener(onReceiveFields: _fieldsChanged);
    _listener.start(onViewUpdated: (view) {
      if (mounted) setState(() => _settings = FeedViewSettings.fromExtra(view.extra));
    },);
  }

  void _fieldsChanged(List<FieldInfo> _) {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    widget.controller.fieldController.removeListener(onFieldsListener: _fieldsChanged);
    unawaited(_listener.stop());
    super.dispose();
  }

  Future<void> _write(Future<bool> Function() action) async {
    if (_disabled) return;
    setState(() { _saving = true; _failed = false; });
    bool success = false;
    try {
      final access = await _FeedAccess.read(widget.initialView.id);
      if (access?.editable == true) success = await action();
    } catch (_) {
      success = false;
    } finally {
      if (mounted) setState(() { _saving = false; _failed = !success; });
    }
  }

  Future<void> _setPresentation(String key, Object visible) => _write(() async {
    final result = await ViewBackendService.updateViewExtra(
      viewId: widget.initialView.id,
      update: (extra) {
        final raw = extra[appFlowyFeedViewSettingsKey];
        final settings = raw is Map
            ? Map<String, dynamic>.from(raw) : <String, dynamic>{};
        settings[key] = visible;
        extra[appFlowyFeedViewSettingsKey] = settings;
      },
    );
    if (result.isFailure) return false;
    if (mounted) {
      setState(() => _settings = result.fold(
        (view) => FeedViewSettings.fromExtra(view.extra), (_) => _settings,),);
    }
    return true;
  });

  Future<void> _setField(String fieldId, bool visible) async {
    final field = widget.controller.fieldController.getField(fieldId);
    if (field == null || field.isPrimary) return;
    final fields = widget.controller.fieldController.fieldInfos
        .where((candidate) => !candidate.isPrimary);
    final selected = _settings.visiblePropertyIds == null
        ? fields
            .where((candidate) => candidate.visibility?.isVisibleState() ?? false)
            .map((candidate) => candidate.id)
            .toSet()
        : Set<String>.from(_settings.visiblePropertyIds!);
    if (visible) {
      selected.add(fieldId);
    } else {
      selected.remove(fieldId);
    }
    final selectedIds = selected.toList()..sort();
    await _setPresentation('visible_property_ids', selectedIds);
  }

  Future<void> _resetPropertyVisibility() => _write(() async {
    final result = await ViewBackendService.updateViewExtra(
      viewId: widget.initialView.id,
      update: (extra) {
        final raw = extra[appFlowyFeedViewSettingsKey];
        if (extra.containsKey(appFlowyFeedViewSettingsKey) && raw is! Map) {
          throw const FormatException('Invalid feed metadata');
        }
        final settings = raw is Map
            ? Map<String, dynamic>.from(raw)
            : <String, dynamic>{};
        settings.remove('visible_property_ids');
        extra[appFlowyFeedViewSettingsKey] = settings;
      },
    );
    if (result.isFailure) return false;
    if (mounted) {
      setState(() => _settings = FeedViewSettings.fromExtra(
        result.fold((view) => view.extra, (_) => widget.initialView.extra),
      ),);
    }
    return true;
  });

  @override
  Widget build(BuildContext context) {
    final fields = widget.controller.fieldController.fieldInfos.where((field) =>
      !field.isPrimary && field.name.toLowerCase().contains(_fieldQuery.toLowerCase()),);
    return AlertDialog(
      shape: computedPropertyDialogShape(context),
      titlePadding: const EdgeInsetsDirectional.fromSTEB(16, 16, 16, 4),
      contentPadding: const EdgeInsetsDirectional.fromSTEB(16, 8, 16, 8),
      actionsPadding: const EdgeInsetsDirectional.fromSTEB(8, 0, 8, 8),
      title: Text('databaseFeed.settings'.tr(), style: Theme.of(context).textTheme.titleMedium),
      content: SizedBox(
        width: 380,
        child: SingleChildScrollView(child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('databaseFeed.layoutSettings'.tr(), style: Theme.of(context).textTheme.titleSmall),
            const SizedBox(height: 8),
            DropdownButtonFormField<FeedOpenMode>(
              value: _settings.openMode,
              decoration: InputDecoration(labelText: 'databaseFeed.openPagesIn'.tr()),
              items: [
                for (final mode in FeedOpenMode.values)
                  DropdownMenuItem(value: mode, child: Text('databaseFeed.openMode.${mode.name}'.tr())),
              ],
              onChanged: _disabled ? null : (value) {
                if (value != null) _setPresentation('open_mode', value.name);
              },
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<FeedCardWidth>(
              value: _settings.cardWidth,
              decoration: InputDecoration(labelText: 'databaseFeed.cardWidth'.tr()),
              items: [
                for (final width in FeedCardWidth.values)
                  DropdownMenuItem(value: width, child: Text('databaseFeed.width.${width.name}'.tr())),
              ],
              onChanged: _disabled ? null : (value) {
                if (value != null) _setPresentation('card_width', value.name);
              },
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<FeedPropertyLayout>(
              value: _settings.propertyLayout,
              decoration: InputDecoration(labelText: 'databaseFeed.propertyLayout'.tr()),
              items: [
                for (final layout in FeedPropertyLayout.values)
                  DropdownMenuItem(value: layout, child: Text('databaseFeed.properties.${layout.name}'.tr())),
              ],
              onChanged: _disabled ? null : (value) {
                if (value != null) _setPresentation('property_layout', value.name);
              },
            ),
            const SizedBox(height: 12),
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              title: Text('databaseGallery.showPageCover'.tr()),
              value: _settings.showCover,
              onChanged: _disabled ? null : (value) => _setPresentation('show_cover', value),
            ),
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              title: Text('databaseGallery.showDocumentPreview'.tr()),
              value: _settings.showContent,
              onChanged: _disabled ? null : (value) => _setPresentation('show_content', value),
            ),
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              title: Text('databaseFeed.showMedia'.tr()),
              value: _settings.showMedia,
              onChanged: _disabled ? null : (value) => _setPresentation('show_media', value),
            ),
            const Divider(),
            Row(children: [
              Expanded(child: Text('databaseGallery.propertiesOnCard'.tr(),
                style: Theme.of(context).textTheme.titleSmall,),),
              TextButton(
                onPressed: _disabled || _settings.visiblePropertyIds == null
                    ? null : _resetPropertyVisibility,
                child: Text('databaseGallery.resetProperties'.tr()),
              ),
            ],),
            Text('databaseGallery.titleAlwaysVisible'.tr()),
            const SizedBox(height: 8),
            TextField(onChanged: (value) => setState(() => _fieldQuery = value),
              decoration: InputDecoration(prefixIcon: const Icon(Icons.search),
                hintText: 'databaseFeed.searchProperties'.tr(), isDense: true,),),
            for (final field in fields)
              CheckboxListTile.adaptive(
                contentPadding: EdgeInsets.zero,
                dense: true,
                title: Text(field.name),
                value: _settings.visiblePropertyIds?.contains(field.id) ??
                    (field.visibility?.isVisibleState() ?? false),
                onChanged: _disabled ? null : (value) => _setField(field.id, value ?? false),
              ),
            const Divider(),
            Text('databaseFeed.sortHint'.tr()),
            if (!widget.editable) Text('databaseFeed.readOnly'.tr()),
            if (_saving) const LinearProgressIndicator(minHeight: 2),
            if (_failed) Text('databaseFeed.saveFailed'.tr(),
              style: TextStyle(color: Theme.of(context).colorScheme.error),),
          ],
        ),),
      ),
      actions: [TextButton(
        onPressed: _saving ? null : () => Navigator.pop(context),
        child: Text('databaseFeed.close'.tr()),
      ),],
    );
  }
}
