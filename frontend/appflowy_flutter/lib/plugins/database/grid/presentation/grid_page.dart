import 'package:appflowy/plugins/database/grid/presentation/grid_inline_sub_items.dart';
import 'dart:async';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
import 'package:appflowy/plugins/database/application/formula/computed_query_service.dart';
import 'package:appflowy/plugins/database/application/tab_bar_bloc.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/forms/form_standalone_metadata.dart';
import 'package:appflowy/plugins/database/forms/presentation/standalone_form_page.dart';
import 'package:appflowy/plugins/database/grid/presentation/chart_page.dart';
import 'package:appflowy/plugins/database/grid/presentation/dashboard_page.dart';
import 'package:appflowy/plugins/database/grid/presentation/gallery_page.dart';
import 'package:appflowy/plugins/database/grid/presentation/feed_page.dart';
import 'package:appflowy/plugins/database/grid/presentation/map_page.dart';
import 'package:appflowy/plugins/database/grid/presentation/timeline_page.dart';
import 'package:appflowy/plugins/database/domain/sort_service.dart';
import 'package:appflowy/plugins/database/grid/presentation/widgets/calculations/calculations_row.dart';
import 'package:appflowy/plugins/database/grid/presentation/widgets/toolbar/grid_setting_bar.dart';
import 'package:appflowy/plugins/database/tab_bar/desktop/setting_menu.dart';
import 'package:appflowy/plugins/database/widgets/cell/editable_cell_builder.dart';
import 'package:appflowy/plugins/database_document/database_document_plugin.dart';
import 'package:appflowy/startup/plugin/plugin.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/shared/flowy_error_page.dart';
import 'package:appflowy/workspace/application/action_navigation/action_navigation_bloc.dart';
import 'package:appflowy/workspace/application/action_navigation/navigation_action.dart';
import 'package:appflowy/workspace/application/tabs/tabs_bloc.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-error/code.pbenum.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flowy_infra_ui/style_widget/scrolling/styled_scrollview.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:linked_scroll_controller/linked_scroll_controller.dart';
import 'package:provider/provider.dart';

import '../../application/database_controller.dart';
import '../../application/row/row_controller.dart';
import '../../tab_bar/tab_bar_view.dart';
import '../../widgets/row/row_detail.dart';
import '../application/grid_bloc.dart';
import 'grid_scroll.dart';
import 'grid_row_selection.dart';
import 'grid_sub_items.dart';
import 'grid_task_dependencies.dart';
import 'grid_sprints.dart';
import 'layout/layout.dart';
import 'layout/sizes.dart';
import 'widgets/footer/grid_footer.dart';
import 'widgets/header/grid_header.dart';
import 'widgets/row/row.dart';
import 'widgets/shortcuts.dart';
import 'widgets/toolbar/grid_view_settings.dart';

class ToggleExtensionNotifier extends ChangeNotifier {
  bool _isToggled = false;

  bool get isToggled => _isToggled;

  void toggle() {
    _isToggled = !_isToggled;
    notifyListeners();
  }
}

class DesktopGridTabBarBuilderImpl extends DatabaseTabBarItemBuilder {
  final _toggleExtension = ToggleExtensionNotifier();

  @override
  Widget content(
    BuildContext context,
    ViewPB view,
    DatabaseController controller,
    bool shrinkWrap,
    String? initialRowId,
  ) {
    if (isStandaloneFormView(view)) {
      return StandaloneFormPage(
        key: _makeValueKey(controller),
        view: view,
        controller: controller,
        shrinkWrap: shrinkWrap,
        initialRowId: initialRowId,
        tableBuilder: (_) => GridPage(
          view: view,
          databaseController: controller,
          initialRowId: initialRowId,
          shrinkWrap: shrinkWrap,
        ),
      );
    }
    if (isDashboardDatabaseView(view)) {
      return DashboardPage(
        key: _makeValueKey(controller),
        view: view,
        databaseController: controller,
        shrinkWrap: shrinkWrap,
      );
    }

    if (isChartDatabaseView(view)) {
      return ChartPage(
        key: _makeValueKey(controller),
        view: view,
        databaseController: controller,
        shrinkWrap: shrinkWrap,
      );
    }

    if (isTimelineDatabaseView(view)) {
      return TimelinePage(
        key: _makeValueKey(controller),
        view: view,
        databaseController: controller,
        initialRowId: initialRowId,
        shrinkWrap: shrinkWrap,
      );
    }

    if (isMapDatabaseView(view)) {
      return MapPage(
        key: _makeValueKey(controller),
        view: view,
        databaseController: controller,
        initialRowId: initialRowId,
        shrinkWrap: shrinkWrap,
      );
    }

    if (isFeedDatabaseView(view)) {
      return FeedPage(
        key: _makeValueKey(controller),
        view: view,
        databaseController: controller,
        initialRowId: initialRowId,
        shrinkWrap: shrinkWrap,
      );
    }

    if (isGalleryDatabaseView(view) || isListDatabaseView(view)) {
      return GalleryPage(
        key: _makeValueKey(controller),
        view: view,
        databaseController: controller,
        initialRowId: initialRowId,
        shrinkWrap: shrinkWrap,
        isListView: isListDatabaseView(view),
      );
    }

    return GridPage(
      key: _makeValueKey(controller),
      view: view,
      databaseController: controller,
      initialRowId: initialRowId,
      shrinkWrap: shrinkWrap,
    );
  }

  @override
  Widget settingBar(BuildContext context, DatabaseController controller) {
    return GridSettingBar(
      key: _makeValueKey(controller),
      controller: controller,
      toggleExtension: _toggleExtension,
    );
  }

  @override
  Widget settingBarExtension(
    BuildContext context,
    DatabaseController controller,
  ) {
    return DatabaseViewSettingExtension(
      key: _makeValueKey(controller),
      viewId: controller.viewId,
      databaseController: controller,
      toggleExtension: _toggleExtension,
    );
  }

  @override
  void dispose() {
    _toggleExtension.dispose();
    super.dispose();
  }

  ValueKey _makeValueKey(DatabaseController controller) {
    return ValueKey(controller.viewId);
  }
}

class GridPage extends StatefulWidget {
  const GridPage({
    super.key,
    required this.view,
    required this.databaseController,
    this.onDeleted,
    this.initialRowId,
    this.shrinkWrap = false,
  });

  final ViewPB view;
  final DatabaseController databaseController;
  final VoidCallback? onDeleted;
  final String? initialRowId;
  final bool shrinkWrap;

  @override
  State<GridPage> createState() => _GridPageState();
}

class _GridPageState extends State<GridPage> {
  bool _didOpenInitialRow = false;

  late final GridBloc gridBloc = GridBloc(
    view: widget.view,
    databaseController: widget.databaseController,
    shrinkWrapped: widget.shrinkWrap,
  )..add(const GridEvent.initial());

  @override
  void dispose() {
    gridBloc.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MultiBlocProvider(
      providers: [
        BlocProvider<GridBloc>(
          create: (_) => gridBloc,
        ),
        BlocProvider(
          create: (context) => PageAccessLevelBloc(view: widget.view)
            ..add(PageAccessLevelEvent.initial()),
        ),
      ],
      child: BlocListener<ActionNavigationBloc, ActionNavigationState>(
        listener: (context, state) {
          final action = state.action;
          if (action?.type == ActionType.openRow &&
              action?.objectId == widget.view.id) {
            final rowId = action!.arguments?[ActionArgumentKeys.rowId];
            if (rowId != null) {
              // If Reminder in existing database is pressed
              // then open the row
              _openRow(context, rowId);
            }
          }
        },
        child: BlocConsumer<GridBloc, GridState>(
          listener: listener,
          builder: (context, state) => state.loadingState.map(
            idle: (_) => const SizedBox.shrink(),
            loading: (_) => const Center(
              child: CircularProgressIndicator.adaptive(),
            ),
            finish: (result) => result.successOrFail.fold(
              (_) => GridShortcuts(
                child: GridPageContent(
                  key: ValueKey(widget.view.id),
                  view: widget.view,
                  openRow: _openRow,
                  shrinkWrap: widget.shrinkWrap,
                ),
              ),
              (err) => Center(child: AppFlowyErrorPage(error: err)),
            ),
          ),
        ),
      ),
    );
  }

  void _openRow(BuildContext context, String rowId) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      unawaited(_openRowWithSettings(context, rowId));
    });
  }

  Future<void> _openRowWithSettings(BuildContext context, String rowId) async {
    if (!context.mounted) return;
    final gridBloc = context.read<GridBloc>();
    final rowCache = gridBloc.rowCache;
    final rowMeta = rowCache.getRow(rowId)?.rowMeta;
    if (rowMeta == null) return;

    final viewResult = await ViewBackendService.getView(widget.view.id);
    if (!context.mounted) return;
    final currentView = viewResult.fold((view) => view, (_) => null);
    final openMode = currentView == null
        ? DatabasePageOpenMode.center
        : GridViewSettings.fromExtra(currentView.extra).openMode;

    if (!widget.shrinkWrap &&
        openMode == DatabasePageOpenMode.fullPage &&
        await _openDatabasePage(context, widget.view, rowMeta)) {
      return;
    }
    if (!context.mounted) return;

    final rowController = RowController(
      viewId: widget.view.id,
      rowMeta: rowMeta,
      rowCache: rowCache,
    );

    FlowyOverlay.show(
      context: context,
      builder: (_) => BlocProvider.value(
        value: context.read<UserWorkspaceBloc>(),
        child: RowDetailPage(
          databaseController: context.read<GridBloc>().databaseController,
          rowController: rowController,
          userProfile: context.read<GridBloc>().userProfile,
          sidePeek: !widget.shrinkWrap && openMode == DatabasePageOpenMode.side,
        ),
      ),
    );
  }

  Future<bool> _openDatabasePage(
    BuildContext context,
    ViewPB view,
    RowMetaPB rowMeta,
  ) async {
    try {
      final latestViewResult = await ViewBackendService.getView(view.id);
      final latestView = latestViewResult.fold((value) => value, (_) => null);
      if (latestView == null || latestView.isLocked) return false;

      final accessRepository = RustPageAccessLevelRepositoryImpl();
      Future<bool> canWrite(String viewId) async {
        final access = await accessRepository.getAccessLevel(
          viewId,
          failOnLookupError: true,
        );
        return access.fold(
          (level) =>
              level == ShareAccessLevel.fullAccess ||
              level == ShareAccessLevel.readAndWrite,
          (_) => false,
        );
      }

      if (!await canWrite(view.id)) return false;
      final latestRowResult =
          await RowBackendService(viewId: view.id).getRowMeta(rowMeta.id);
      final latestRow = latestRowResult.fold((row) => row, (_) => null);
      if (latestRow == null ||
          latestRow.documentId.isEmpty ||
          latestRow.isDocumentEmpty ||
          latestRow.documentId != rowMeta.documentId) {
        return false;
      }

      final databaseResult =
          await DatabaseViewBackendService(viewId: view.id).getDatabaseId();
      final databaseId = databaseResult.fold((value) => value, (_) => null);
      if (databaseId == null) return false;

      final documentResult = await ViewBackendService.getView(
        latestRow.documentId,
      );
      final document = documentResult.fold((value) => value, (_) => null);
      if (document == null ||
          document.isLocked ||
          !await canWrite(latestRow.documentId)) {
        return false;
      }

      final freshViewResult = await ViewBackendService.getView(view.id);
      final freshView = freshViewResult.fold((value) => value, (_) => null);
      final freshDocumentResult =
          await ViewBackendService.getView(latestRow.documentId);
      final freshDocument =
          freshDocumentResult.fold((value) => value, (_) => null);
      final freshRowResult =
          await RowBackendService(viewId: view.id).getRowMeta(rowMeta.id);
      final freshRow = freshRowResult.fold((value) => value, (_) => null);
      if (!context.mounted ||
          freshView == null ||
          freshView.isLocked ||
          freshDocument == null ||
          freshDocument.isLocked ||
          freshRow == null ||
          freshRow.documentId != latestRow.documentId ||
          !await canWrite(view.id) ||
          !await canWrite(latestRow.documentId)) {
        return false;
      }

      getIt<TabsBloc>().add(
        TabsEvent.openPlugin(
          plugin: DatabaseDocumentPlugin(
            data: DatabaseDocumentContext(
              view: freshView,
              databaseId: databaseId,
              rowId: latestRow.id,
              documentId: latestRow.documentId,
            ),
            pluginType: PluginType.databaseDocument,
          ),
          setLatest: false,
        ),
      );
      return true;
    } catch (_) {
      return false;
    }
  }

  void listener(BuildContext context, GridState state) {
    state.loadingState.whenOrNull(
      // If initial row id is defined, open row details overlay
      finish: (_) async {
        if (widget.initialRowId != null && !_didOpenInitialRow) {
          _didOpenInitialRow = true;

          _openRow(context, widget.initialRowId!);
          return;
        }

        final bloc = context.read<DatabaseTabBarBloc>();
        final isCurrentView =
            bloc.state.tabBars[bloc.state.selectedIndex].viewId ==
                widget.view.id;

        if (state.openRowDetail && state.createdRow != null && isCurrentView) {
          _openRow(context, state.createdRow!.id);
          context.read<GridBloc>().add(const GridEvent.resetCreatedRow());
        }
      },
    );
  }
}

class GridPageContent extends StatefulWidget {
  const GridPageContent({
    super.key,
    required this.view,
    required this.openRow,
    this.shrinkWrap = false,
  });

  final ViewPB view;
  final void Function(BuildContext, String) openRow;
  final bool shrinkWrap;

  @override
  State<GridPageContent> createState() => _GridPageContentState();
}

class _GridPageContentState extends State<GridPageContent> {
  final _rowSelectionController = GridRowSelectionController();
  final _scrollController = GridScrollController(
    scrollGroupController: LinkedScrollControllerGroup(),
  );
  late final ScrollController headerScrollController;

  @override
  void initState() {
    super.initState();
    headerScrollController = _scrollController.linkHorizontalController();
  }

  @override
  void dispose() {
    _scrollController.dispose();
    _rowSelectionController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return GridRowSelectionScope(
      controller: _rowSelectionController,
      child: GridInlineSubItems(
        key: ValueKey(widget.view.id),
        viewId: widget.view.id,
        allowFlat: !widget.shrinkWrap &&
            context.watch<PageAccessLevelBloc>().state.isEditable,
        child: BlocListener<GridBloc, GridState>(
          listenWhen: (previous, current) =>
              previous.rowInfos != current.rowInfos,
          listener: (_, state) => _rowSelectionController.retainRows(
            state.rowInfos.map((row) => row.rowId).toSet(),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (!widget.shrinkWrap) const GridSubItemDisplayButton(),
              if (!widget.shrinkWrap)
                GridRowSelectionToolbar(
                    controller: _rowSelectionController,
                    showStartButton: false),
              _GridHeader(
                headerScrollController: headerScrollController,
                editable: context.read<PageAccessLevelBloc>().state.isEditable,
                shrinkWrap: widget.shrinkWrap,
              ),
              _GridRows(
                viewId: widget.view.id,
                scrollController: _scrollController,
                openRow: widget.openRow,
                shrinkWrap: widget.shrinkWrap,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _GridHeader extends StatelessWidget {
  const _GridHeader({
    required this.headerScrollController,
    required this.editable,
    required this.shrinkWrap,
  });

  final ScrollController headerScrollController;
  final bool editable;
  final bool shrinkWrap;

  @override
  Widget build(BuildContext context) {
    Widget child = BlocBuilder<GridBloc, GridState>(
      builder: (_, state) => GridHeaderSliverAdaptor(
        viewId: state.viewId,
        anchorScrollController: headerScrollController,
        shrinkWrap: shrinkWrap,
      ),
    );

    if (!editable) {
      child = IgnorePointer(
        child: child,
      );
    }

    return child;
  }
}

class _GridRows extends StatefulWidget {
  const _GridRows({
    required this.viewId,
    required this.scrollController,
    required this.openRow,
    this.shrinkWrap = false,
  });

  final String viewId;
  final GridScrollController scrollController;
  final void Function(BuildContext, String) openRow;

  /// When [shrinkWrap] is active, the Grid will show items according to
  /// GridState.visibleRows and will not have a vertical scroll area.
  ///
  final bool shrinkWrap;

  @override
  State<_GridRows> createState() => _GridRowsState();
}

class _GridRowsState extends State<_GridRows> {
  bool showFloatingCalculations = false;
  bool isAtBottom = false;

  @override
  void initState() {
    super.initState();
    if (!widget.shrinkWrap) {
      _evaluateFloatingCalculations();
      widget.scrollController.verticalController.addListener(_onScrollChanged);
    }
  }

  void _onScrollChanged() {
    final controller = widget.scrollController.verticalController;
    final isAtBottom = controller.position.atEdge && controller.offset > 0 ||
        controller.offset >= controller.position.maxScrollExtent - 1;
    if (isAtBottom != this.isAtBottom) {
      setState(() => this.isAtBottom = isAtBottom);
    }
  }

  @override
  void dispose() {
    if (!widget.shrinkWrap) {
      widget.scrollController.verticalController
          .removeListener(_onScrollChanged);
    }
    super.dispose();
  }

  void _evaluateFloatingCalculations() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && !widget.shrinkWrap) {
        setState(() {
          final verticalController = widget.scrollController.verticalController;
          // maxScrollExtent is 0.0 if scrolling is not possible
          showFloatingCalculations =
              verticalController.position.maxScrollExtent > 0;

          isAtBottom = verticalController.position.atEdge &&
              verticalController.offset > 0;
        });
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final databaseSize = context.watch<DatabasePluginWidgetBuilderSize?>();
    final paddingLeft = databaseSize?.paddingLeftWithMaxDocumentWidth ?? 0.0;
    final fields = context.select((GridBloc bloc) => bloc.state.fields);
    Widget child;
    if (widget.shrinkWrap) {
      child = LayoutBuilder(builder: (context, constraints) {
        final intrinsicWidth = GridLayout.headerWidth(
          (databaseSize?.horizontalPadding ?? 0) * 3 + paddingLeft,
          fields,
        );
        final width = GridLayout.viewportWidth(
            intrinsicWidth, constraints.maxWidth,
            fullWidth: databaseSize?.fullWidth ?? false);
        return Scrollbar(
          controller: widget.scrollController.horizontalController,
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            controller: widget.scrollController.horizontalController,
            child: SizedBox(
              width: width,
              child: _shrinkWrapRenderList(context),
            ),
          ),
        );
      });
    } else {
      child = _WrapScrollView(
        scrollController: widget.scrollController,
        contentWidth: GridLayout.headerWidth(
          context.read<DatabasePluginWidgetBuilderSize>().horizontalPadding,
          fields,
        ),
        child: BlocListener<GridBloc, GridState>(
          listenWhen: (previous, current) =>
              previous.rowCount != current.rowCount,
          listener: (context, state) => _evaluateFloatingCalculations(),
          child: ScrollConfiguration(
            behavior:
                ScrollConfiguration.of(context).copyWith(scrollbars: false),
            child: _renderList(context),
          ),
        ),
      );
    }

    if (widget.shrinkWrap) {
      return child;
    }

    return Flexible(child: child);
  }

  Widget _shrinkWrapRenderList(BuildContext context) {
    final state = context.read<GridBloc>().state;
    final databaseSize = context.read<DatabasePluginWidgetBuilderSize?>();
    return ListView(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      padding: EdgeInsetsDirectional.fromSTEB(
        databaseSize?.paddingLeft ?? 0.0,
        0,
        databaseSize?.horizontalPadding ?? 0.0,
        0,
      ),
      children: [
        widget.shrinkWrap
            ? _reorderableListView(state)
            : Expanded(child: _reorderableListView(state)),
        if (showFloatingCalculations && !widget.shrinkWrap) ...[
          _PositionedCalculationsRow(
            viewId: widget.viewId,
            isAtBottom: isAtBottom,
          ),
        ],
      ],
    );
  }

  Widget _renderList(BuildContext context) {
    final state = context.read<GridBloc>().state;
    final include = InlineSubItemsScope.watch(context)?.include ?? SubItemInclude.all;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        widget.shrinkWrap
            ? _reorderableListView(state)
            : Expanded(child: _reorderableListView(state)),
        if (showFloatingCalculations && !widget.shrinkWrap && include == SubItemInclude.all)
          _PositionedCalculationsRow(viewId: widget.viewId, isAtBottom: isAtBottom),
      ],
    );
  }

  Widget _reorderableListView(GridState state) {
    final outerInclude = InlineSubItemsScope.watch(context)?.include ?? SubItemInclude.all;
    final List<Widget> footer = [
      if (outerInclude != SubItemInclude.children) const GridRowBottomBar(),
      if (widget.shrinkWrap && state.visibleRows < state.rowInfos.length)
        const GridRowLoadMoreButton(),
      if (!showFloatingCalculations && outerInclude == SubItemInclude.all)
        GridCalculationsRow(viewId: widget.viewId),
    ];
    final controller = context.read<GridBloc>().databaseController;
    return ValueListenableBuilder<int>(
      valueListenable: controller.computedGroupsRevision,
      builder: (context, _, __) {
        if (controller.computedQueryLoading) {
          return const Center(child: CircularProgressIndicator.adaptive());
        }
        final error = controller.computedQueryError;
        if (error != null) {
          return Center(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(error, style: Theme.of(context).textTheme.bodyMedium),
                  TextButton(
                    onPressed: () => unawaited(controller.refreshComputedQueryRows()),
                    child: Text('databaseFormulaGraph.retry'.tr()),
                  ),
                ],
              ),
            ),
          );
        }
        // Embeds cap visible rows; section headers do not consume that limit.
        final subItemScope = InlineSubItemsScope.watch(context);
        final hierarchy = subItemScope?.notifier;
        final include = subItemScope?.include ?? SubItemInclude.all;
        final baseIds = state.rowInfos.map((row) => row.rowId);
        final projected = subItemScope?.project(baseIds) ??
            baseIds.map((id) => SubItemEntry(id, 0, 0)).toList();
        final allCounts = include == SubItemInclude.parents
            ? {for (final entry in projected) entry.id: entry.childCount}
            : const <String, int>{};
        final projectedIds = projected.map((entry) => entry.id).toList();
        final visibleRowIds = widget.shrinkWrap
            ? projectedIds.take(state.visibleRows).toList(growable: false)
            : projectedIds;
        final items = <_GridListItem>[];
        final grouped = controller.hasComputedGrouping;
        if (grouped) {
          for (final group in controller.computedGroups) {
            final memberIds = group.rows.map((row) => row.id).toSet();
            final rows = visibleRowIds
                .where(memberIds.contains)
                .toList(growable: false);
            if (rows.isEmpty) continue;
            items.add(_GridListItem.group(
              group,
              shownCount: include == SubItemInclude.all ? null : rows.length,
            ));
            if (!controller.isComputedGroupCollapsed(group.id)) {
              final counts = include == SubItemInclude.parents
                  ? {for (final entry in subItemScope!.project(baseIds.where(memberIds.contains))) entry.id: entry.childCount}
                  : const <String, int>{};
              for (final rowId in rows) {
                items.add(_GridListItem.row(
                  rowId,
                  visibleRowIds.indexOf(rowId),
                  visibleChildCount: counts[rowId],
                  groupId: group.id,
                ));
              }
            }
          }
        } else {
          for (var index = 0; index < visibleRowIds.length; index++) {
            final id = visibleRowIds[index];
            items.add(_GridListItem.row(id, index, visibleChildCount: allCounts[id]));
          }
        }

        final itemCount = items.length + 1;
        return ReorderableListView.builder(
          cacheExtent: 500,
          scrollController: widget.scrollController.verticalController,
          physics: const ClampingScrollPhysics(),
          buildDefaultDragHandles: false,
          shrinkWrap: widget.shrinkWrap,
          proxyDecorator: (child, _, __) => Provider.value(
            value: context.read<DatabasePluginWidgetBuilderSize>(),
            child: Material(
              color: Colors.white.withValues(alpha: .1),
              child: Opacity(opacity: .5, child: child),
            ),
          ),
          onReorder: (fromIndex, newIndex) {
            if (grouped || hierarchy?.hasHierarchy == true) return;
            final toIndex = newIndex > fromIndex ? newIndex - 1 : newIndex;

            if (state.sorts.isNotEmpty) {
              showCancelAndDeleteDialog(
                context: context,
                title: LocaleKeys.grid_sort_sortsActive.tr(
                  namedArgs: {
                    'intention': LocaleKeys.grid_row_reorderRowDescription.tr(),
                  },
                ),
                description: LocaleKeys.grid_sort_removeSorting.tr(),
                confirmLabel: LocaleKeys.button_remove.tr(),
                closeOnAction: true,
                onDelete: () {
                  SortBackendService(viewId: widget.viewId).deleteAllSorts();
                  moveRow(fromIndex, toIndex);
                },
              );
            } else {
              moveRow(fromIndex, toIndex);
            }
          },
          itemCount: itemCount,
          itemBuilder: (context, index) {
            if (index == itemCount - 1) {
              final child = Column(
                key: const Key('grid_footer'),
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: footer,
              );

              if (!context.read<PageAccessLevelBloc>().state.isEditable) {
                return IgnorePointer(
                  key: const Key('grid_footer'),
                  child: child,
                );
              }

              return child;
            }

            final item = items[index];
            final group = item.group;
            if (group != null) {
              return _ComputedGroupHeader(
                key: ValueKey('computed_group_${group.id}'),
                controller: controller,
                group: group,
                shownCount: item.shownCount,
              );
            }
            final row = _renderRow(
              context,
              item.rowId!,
              index: item.index,
              reorderable: !grouped,
            );
            if (item.groupId == null && item.visibleChildCount == null) return row;
            return InlineSubItemCount(
              key: ValueKey(('grid-occurrence', item.groupId, item.rowId)),
              count: item.visibleChildCount ?? 0,
              child: row,
            );
          },
        );
      },
    );
  }

  Widget _renderRow(
    BuildContext context,
    RowId rowId, {
    required int index,
    Animation<double>? animation,
    bool reorderable = true,
  }) {
    final databaseController = context.read<GridBloc>().databaseController;
    final DatabaseController(:viewId, :rowCache) = databaseController;
    final rowMeta = rowCache.getRow(rowId)?.rowMeta;

    /// Return placeholder widget if the rowMeta is null.
    if (rowMeta == null) {
      Log.warn('RowMeta is null for rowId: $rowId');
      return SizedBox.shrink(key: ValueKey('missing_row_$rowId'));
    }

    final child = GridRow(
      key: ValueKey("grid_row_$rowId"),
      shrinkWrap: widget.shrinkWrap,
      fieldController: databaseController.fieldController,
      rowId: rowId,
      viewId: viewId,
      index: index,
      reorderable: reorderable &&
          InlineSubItemsScope.of(context)?.hasHierarchy != true,
      editable: context.watch<PageAccessLevelBloc>().state.isEditable,
      rowController: RowController(
        viewId: viewId,
        rowMeta: rowMeta,
        rowCache: rowCache,
      ),
      cellBuilder: EditableCellBuilder(databaseController: databaseController),
      openDetailPage: (rowDetailContext) =>
          widget.openRow(rowDetailContext, rowId),
    );

    if (animation != null) {
      return SizeTransition(sizeFactor: animation, child: child);
    }

    return child;
  }

  void moveRow(int from, int to) {
    if (from != to) {
      context.read<GridBloc>().add(GridEvent.moveRow(from, to));
    }
  }
}

class _GridListItem {
  const _GridListItem.group(this.group, {this.shownCount})
      : rowId = null,
        index = -1,
        visibleChildCount = null,
        groupId = null;

  const _GridListItem.row(this.rowId, this.index, {this.visibleChildCount, this.groupId})
      : group = null, shownCount = null;

  final ComputedQueryGroup? group;
  final RowId? rowId;
  final int index;
  final int? shownCount;
  final int? visibleChildCount;
  final String? groupId;
}

class _ComputedGroupHeader extends StatelessWidget {
  const _ComputedGroupHeader({
    super.key,
    required this.controller,
    required this.group,
    this.shownCount,
  });

  final DatabaseController controller;
  final ComputedQueryGroup group;
  final int? shownCount;

  @override
  Widget build(BuildContext context) {
    final collapsed = controller.isComputedGroupCollapsed(group.id);
    final colors = Theme.of(context).colorScheme;
    final label = group.isEmpty
        ? 'databaseComputedGrouping.empty'.tr()
        : group.name;
    final chevron = collapsed
        ? Directionality.of(context) == TextDirection.rtl
            ? Icons.chevron_left
            : Icons.chevron_right
        : Icons.expand_more;

    return Semantics(
      button: true,
      label: 'databaseComputedGrouping.groupHeader'.tr(
        namedArgs: {'name': label, 'count': '${shownCount ?? group.rows.length}'},
      ),
      child: Material(
        color: colors.surfaceContainerLow,
        child: InkWell(
          onTap: () async {
            final result = await controller.setComputedGroupCollapsed(
              group.id,
              collapsed: !collapsed,
            );
            if (context.mounted && result.isFailure) {
              final key = result.getFailure().code == ErrorCode.UserUnauthorized
                  ? 'databaseFilterTree.permissionDenied'
                  : 'databaseComputedGrouping.saveFailed';
              ScaffoldMessenger.maybeOf(context)?.showSnackBar(
                SnackBar(content: Text(key.tr())),
              );
            }
          },
          child: Container(
            constraints: const BoxConstraints(minHeight: 44),
            padding: const EdgeInsetsDirectional.fromSTEB(12, 4, 12, 4),
            decoration: BoxDecoration(
              border: Border(
                bottom: BorderSide(
                  color: AFThemeExtension.of(context).borderColor,
                ),
              ),
            ),
            child: Row(
              children: [
                Icon(chevron, size: 18, color: colors.onSurfaceVariant),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                          color: colors.onSurface,
                          fontWeight: FontWeight.w600,
                        ),
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  '${shownCount ?? group.rows.length}',
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: colors.onSurfaceVariant,
                      ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _WrapScrollView extends StatelessWidget {
  const _WrapScrollView({
    required this.contentWidth,
    required this.scrollController,
    required this.child,
  });

  final GridScrollController scrollController;
  final double contentWidth;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final fullWidth =
        context.watch<DatabasePluginWidgetBuilderSize?>()?.fullWidth ?? false;
    return LayoutBuilder(
        builder: (context, constraints) => ScrollbarListStack(
              includeInsets: false,
              axis: Axis.vertical,
              controller: scrollController.verticalController,
              barSize: GridSize.scrollBarSize,
              autoHideScrollbar: false,
              child: StyledSingleChildScrollView(
                autoHideScrollbar: false,
                includeInsets: false,
                controller: scrollController.horizontalController,
                axis: Axis.horizontal,
                child: SizedBox(
                  width: GridLayout.viewportWidth(
                      contentWidth, constraints.maxWidth,
                      fullWidth: fullWidth),
                  child: child,
                ),
              ),
            ));
  }
}

/// This Widget is used to show the Calculations Row at the bottom of the Grids ScrollView
/// when the ScrollView is scrollable.
///
class _PositionedCalculationsRow extends StatefulWidget {
  const _PositionedCalculationsRow({
    required this.viewId,
    this.isAtBottom = false,
  });

  final String viewId;

  /// We don't need to show the top border if the scroll offset
  /// is at the bottom of the ScrollView.
  ///
  final bool isAtBottom;

  @override
  State<_PositionedCalculationsRow> createState() =>
      _PositionedCalculationsRowState();
}

class _PositionedCalculationsRowState
    extends State<_PositionedCalculationsRow> {
  @override
  Widget build(BuildContext context) {
    return Container(
      margin: EdgeInsetsDirectional.only(
        start:
            context.read<DatabasePluginWidgetBuilderSize>().horizontalPadding,
      ),
      padding: const EdgeInsets.only(bottom: 10),
      decoration: BoxDecoration(
        color: Theme.of(context).canvasColor,
        border: widget.isAtBottom
            ? null
            : Border(
                top: BorderSide(
                  color: AFThemeExtension.of(context).borderColor,
                ),
              ),
      ),
      child: SizedBox(
        height: 36,
        width: double.infinity,
        child: GridCalculationsRow(
          key: const Key('floating_grid_calculations'),
          viewId: widget.viewId,
          includeDefaultInsets: false,
        ),
      ),
    );
  }
}
