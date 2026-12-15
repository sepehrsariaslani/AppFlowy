import 'dart:async';
import 'dart:collection';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/mobile/presentation/database/card/card_detail/mobile_card_detail_screen.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/request_generation.dart';
import 'package:appflowy/plugins/database/application/row/row_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_service.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
import 'package:appflowy/plugins/database/application/row/subgroup_model.dart';
import 'package:appflowy/plugins/database/board/application/group_controller.dart';
import 'package:appflowy/plugins/database/board/group_ext.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_row_selection.dart';
import 'package:appflowy/plugins/database/grid/presentation/list_nested_sub_item.dart';
import 'package:appflowy/plugins/database/widgets/card/card.dart';
import 'package:appflowy/plugins/database/widgets/card/list_row_conditional_color.dart';
import 'package:appflowy/plugins/database/widgets/subgroup/subgroup_view.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_builder.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_style_maps/desktop_board_card_cell_style.dart';
import 'package:appflowy/plugins/database/widgets/row/row_detail.dart';
import 'package:appflowy/plugins/database_document/database_document_plugin.dart';
import 'package:appflowy/shared/flowy_error_page.dart';
import 'package:appflowy/startup/plugin/plugin.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/workspace/application/tabs/tabs_bloc.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy/workspace/application/action_navigation/action_navigation_bloc.dart';
import 'package:appflowy/workspace/application/action_navigation/navigation_action.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flowy_infra_ui/style_widget/hover.dart';
import 'package:flutter/material.dart' hide Card;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:protobuf/protobuf.dart' show GeneratedMessageGenericExtensions;
import 'package:universal_platform/universal_platform.dart';

class GalleryPage extends StatefulWidget {
  const GalleryPage({
    super.key,
    required this.view,
    required this.databaseController,
    this.initialRowId,
    this.shrinkWrap = false,
    this.isListView = false,
  });

  final ViewPB view;
  final DatabaseController databaseController;
  final String? initialRowId;
  final bool shrinkWrap;
  final bool isListView;

  @override
  State<GalleryPage> createState() => _GalleryPageState();
}

class _GalleryPageState extends State<GalleryPage> {
  static const _groupPageSize = 24;
  static const _maxConcurrentGroupPageRequests = 4;
  final _rowSelectionController = GridRowSelectionController();

  late final GridBloc _gridBloc = GridBloc(
    view: widget.view,
    databaseController: widget.databaseController,
    shrinkWrapped: widget.shrinkWrap,
  )..add(const GridEvent.initial());
  bool _didOpenInitialRow = false;
  SubItemTree? _listSubItems;
  final _listHierarchy = ScopedListHierarchy();
  bool get _listNested => _listHierarchy.nested;
  Set<String> get _listCollapsed => _listHierarchy.ungrouped;
  GroupedListCollapse get _groupedListCollapse => _listHierarchy.grouped;
  int _listTreeRevision = 0;
  final _previewRevisions = <String, int>{};
  final List<GroupPB> _groups = [];
  final Map<String, SingleGroupListener> _groupListeners = {};
  final Map<String, String> _groupRevisions = {};
  final Map<String, int> _groupRowCounts = {};
  final Map<String, bool> _groupHasMore = {};
  final Set<String> _loadingGroupPages = {};
  final Set<String> _failedGroupPages = {};
  final Queue<_QueuedGroupPage> _queuedGroupPages = Queue();
  final Set<String> _queuedGroupIds = {};
  final Map<String, int> _groupRequestEpochs = {};
  final RequestGeneration _summaryRequests = RequestGeneration();
  int _activeGroupPageRequests = 0;
  bool _didRequestInitialGroupSummaries = false;
  bool _groupSummariesLoaded = false;
  bool _groupSummariesFailed = false;
  late String _galleryExtra = widget.view.extra;
  late ListViewSettings _listSettings =
      ListViewSettings.fromExtra(widget.view.extra);
  late final ViewListener _viewListener = ViewListener(viewId: widget.view.id);
  late final DatabaseCallbacks _databaseCallbacks = DatabaseCallbacks(
    onRowsDeleted: (rowIds) => _rowSelectionController.removeDeletedRows(rowIds),
  );
  late final GroupCallbacks _groupCallbacks = GroupCallbacks(
    onGroupsInvalidated: _refreshGroupSummaries,
  );

  @override
  void initState() {
    super.initState();
    unawaited(_loadListSubItems());
    widget.databaseController.addListener(
      onDatabaseChanged: _databaseCallbacks,
      onGroupChanged: _groupCallbacks,
    );
    _viewListener.start(onViewUpdated: (view) {
      if (!mounted || view.id != widget.view.id || view.extra == _galleryExtra) return;
      setState(() {
        _galleryExtra = view.extra;
        _listSettings = ListViewSettings.fromExtra(view.extra);
        _listSubItems = null;
      });
      unawaited(_loadListSubItems());
    },);
  }

  @override
  void didUpdateWidget(covariant GalleryPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.view.extra != widget.view.extra ||
        oldWidget.view.id != widget.view.id ||
        oldWidget.databaseController != widget.databaseController) {
      _galleryExtra = widget.view.extra;
      _listSettings = ListViewSettings.fromExtra(widget.view.extra);
      _listSubItems = null;
      unawaited(_loadListSubItems());
    }
  }

  Future<void> _loadListSubItems() async {
    if (!widget.isListView || widget.shrinkWrap) return;
    final revision = ++_listTreeRevision;
    final viewId = widget.view.id;
    final controller = widget.databaseController;
    final workspaces = context.read<UserWorkspaceBloc?>();
    final account = workspaces?.state.userProfile.id;
    final workspace = workspaces?.state.currentWorkspace?.workspaceId;

    try {
      final tree = await SubItemService.load(viewId);
      if (!mounted || revision != _listTreeRevision ||
          widget.view.id != viewId || widget.databaseController != controller ||
          workspaces?.state.userProfile.id != account ||
          workspaces?.state.currentWorkspace?.workspaceId != workspace) {
        return;
      }
      setState(() {
        final loadedScope = (
          viewId: viewId,
          controller: controller,
          accountId: account?.toString(),
          workspaceId: workspace,
        );
        _listHierarchy.updateScope(loadedScope);
        _listSubItems = tree;
      });
    } catch (_) {
      // An unavailable hierarchy leaves the existing flat list in place.
    }
  }

  @override
  void dispose() {
    _listTreeRevision++;
    widget.databaseController.removeListener(
      onDatabaseChanged: _databaseCallbacks,
      onGroupChanged: _groupCallbacks,
    );
    _summaryRequests.dispose();
    _queuedGroupPages.clear();
    _queuedGroupIds.clear();
    for (final listener in _groupListeners.values) {
      unawaited(listener.stop());
    }
    _groupListeners.clear();
    _rowSelectionController.dispose();
    unawaited(_viewListener.stop());
    _gridBloc.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return GridRowSelectionScope(
      controller: _rowSelectionController,
      child: MultiBlocProvider(
        providers: [
          BlocProvider<GridBloc>.value(value: _gridBloc),
          BlocProvider(
            create: (_) => PageAccessLevelBloc(view: widget.view)
              ..add(PageAccessLevelEvent.initial()),
          ),
        ],
        child: BlocListener<ActionNavigationBloc, ActionNavigationState>(
          listener: (context, state) {
            final action = state.action;
            if (action?.type == ActionType.openRow &&
                action?.objectId == widget.view.id) {
              final rowId = action!.arguments?[ActionArgumentKeys.rowId];
              if (rowId != null) _openRow(context, rowId);
            }
          },
          child: BlocConsumer<GridBloc, GridState>(
            listener: _onGridStateChanged,
            builder: (context, state) => state.loadingState.map(
              idle: (_) => const SizedBox.shrink(),
              loading: (_) => const Center(
                child: CircularProgressIndicator.adaptive(),
              ),
              finish: (result) => result.successOrFail.fold(
                (_) {
                  if (widget.shrinkWrap) return _buildGallery(context, state);
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      GridRowSelectionToolbar(
                        controller: _rowSelectionController,
                      ),
                      Expanded(child: SubgroupView(
                        key: ValueKey('gallery_subgroup_${widget.view.id}'),
                        controller: widget.databaseController,
                        showControls: UniversalPlatform.isMobile,
                        builder: (context, field, hideEmpty) => _buildGallery(
                          context, state, subgroupField: field, hideEmptySubgroups: hideEmpty,
                        ),
                      ),),
                    ],
                  );
                },
                (error) => Center(child: AppFlowyErrorPage(error: error)),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildGallery(BuildContext context, GridState state, {
    FieldPB? subgroupField,
    bool hideEmptySubgroups = false,
  }) {
    if (_groupSummariesFailed) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('databaseGallery.groupLoadFailed'.tr()),
            const SizedBox(height: 8),
            TextButton(
              onPressed: _refreshGroupSummaries,
              child: Text('databaseGallery.retryGroupLoad'.tr()),
            ),
          ],
        ),
      );
    }
    if (!_groupSummariesLoaded) {
      return const Center(child: CircularProgressIndicator.adaptive());
    }

    final gallerySettings = GalleryViewSettings.fromExtra(_galleryExtra);
    final editable = context.watch<PageAccessLevelBloc>().state.isEditable;
    final tree = _eligibleListTree(context, editable);
    final groupFieldConfigured = widget.databaseController.fieldController
        .fieldInfos.any((field) => field.isGroupField);
    if (_groups.isNotEmpty) {
      return _buildGroupedGallery(
        context,
        gallerySettings: gallerySettings,
        editable: editable,
        subgroupField: subgroupField,
        hideEmptySubgroups: hideEmptySubgroups,
        listTree: groupFieldConfigured ? tree : null,
      );
    }
    final rows = state.rowInfos.take(state.visibleRows).toList();
    final showHierarchyControl = tree != null &&
        !groupFieldConfigured && subgroupField == null;
    final nested = showHierarchyControl && _listNested;
    final entries = nested
        ? tree.project(rows.map((row) => row.rowId), _listCollapsed)
        : null;
    final displayedCount = entries?.length ?? rows.length;
    final showCreateCard = editable && !nested;
    final showLoadMoreCard = state.visibleRows < state.rowInfos.length;
    final itemCount =
        displayedCount + (showCreateCard ? 1 : 0) + (showLoadMoreCard ? 1 : 0);

    if (itemCount == 0) {
      return Center(
        child: Text(
          widget.isListView
              ? 'databaseList.empty'.tr()
              : 'databaseGallery.empty'.tr(),
        ),
      );
    }

    if (widget.isListView) {
      final rowSpacing = _listSettings.rowDensity == ListRowDensity.comfortable
          ? 8.0
          : 4.0;
      final list = ListView.separated(
        padding: const EdgeInsetsDirectional.fromSTEB(16, 12, 16, 24),
        shrinkWrap: widget.shrinkWrap,
        physics:
            widget.shrinkWrap ? const NeverScrollableScrollPhysics() : null,
        itemCount: itemCount,
        separatorBuilder: (_, __) => SizedBox(height: rowSpacing),
        itemBuilder: (context, index) {
          if (index < displayedCount) {
            final entry = entries?[index];
            final id = entry?.id ?? rows[index].rowId;
            final rowMeta = _gridBloc.rowCache.getRow(id)?.rowMeta;
            if (rowMeta == null) return const SizedBox.shrink();
            final card = _buildRowCard(context, rowMeta, gallerySettings: gallerySettings);
            if (entry == null) return card;

            return ListNestedSubItem(
              key: ValueKey(entry.id),
              depth: entry.depth,
              expanded: !_listCollapsed.contains(id),
              expandLabel: 'databaseList.expandSubItems'.tr(),
              collapseLabel: 'databaseList.collapseSubItems'.tr(),
              onToggle: entry.childCount > 0 ? () {
                if (_rowSelectionController.isSelecting ||
                    !context.read<PageAccessLevelBloc>().state.isEditable) {
                  return;
                }
                setState(() {
                  if (!_listCollapsed.add(id)) _listCollapsed.remove(id);
                });
              } : null,
              child: card,
            );
          }

          final actionIndex = index - displayedCount;
          if (showCreateCard && actionIndex == 0) {
            return _buildCreateCard(context, compact: true);
          }

          return _buildLoadMoreCard(context);
        },
      );
      if (!showHierarchyControl) return list;

      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _buildHierarchyControl(
            context,
            branches: nested ? tree.visibleBranches(rows.map((row) => row.rowId)) : const <String>{},
            allowBranchActions: editable,
          ),
          Expanded(child: list),
        ],
      );
    }

    return GridView.builder(
      padding: const EdgeInsets.all(16),
      shrinkWrap: widget.shrinkWrap,
      physics: widget.shrinkWrap ? const NeverScrollableScrollPhysics() : null,
      gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(
        maxCrossAxisExtent: gallerySettings.maxCardWidth,
        mainAxisExtent: gallerySettings.cardHeight,
        crossAxisSpacing: 12,
        mainAxisSpacing: 12,
      ),
      itemCount: itemCount,
      itemBuilder: (context, index) {
        if (index < rows.length) {
          final rowMeta = _gridBloc.rowCache.getRow(rows[index].rowId)?.rowMeta;
          if (rowMeta == null) return const SizedBox.shrink();
          return _buildRowCard(
            context,
            rowMeta,
            gallerySettings: gallerySettings,
          );
        }

        final actionIndex = index - rows.length;
        if (showCreateCard && actionIndex == 0) {
          return _buildCreateCard(context);
        }

        return _buildLoadMoreCard(context);
      },
    );
  }

  SubItemTree? _eligibleListTree(
    BuildContext context,
    bool editable,
  ) {
    final tree = _listSubItems;
    if (!widget.isListView || widget.shrinkWrap || !editable ||
        tree == null || !tree.enabled || tree.parents.isEmpty) {
      return null;
    }
    final scope = context.watch<UserWorkspaceBloc?>()?.state;
    final currentScope = (
      viewId: widget.view.id,
      controller: widget.databaseController,
      accountId: scope?.userProfile.id.toString(),
      workspaceId: scope?.currentWorkspace?.workspaceId,
    );

    return _listHierarchy.isCurrent(currentScope) ? tree : null;
  }

  Widget _buildHierarchyControl(
    BuildContext context, {
    Set<String> branches = const <String>{},
    bool allowBranchActions = false,
  }) {
    bool canChange() => !_rowSelectionController.isSelecting &&
        context.read<PageAccessLevelBloc>().state.isEditable;
    void changeBranches(bool collapse) {
      if (!allowBranchActions || !canChange()) return;
      setState(() {
        if (collapse) {
          _listCollapsed.addAll(branches);
        } else {
          _listCollapsed.removeAll(branches);
        }
      });
    }

    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: Padding(
        padding: const EdgeInsetsDirectional.only(start: 16, end: 8),
        child: Wrap(
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 8,
          children: [
            ListHierarchyModeChip(
              label: 'databaseList.nestedSubItems'.tr(),
              state: _listHierarchy,
              canChange: canChange,
              onChanged: () => setState(() {}),
            ),
            if (branches.isNotEmpty && allowBranchActions &&
                !_rowSelectionController.isSelecting)
              ListHierarchyBranchButtons(
                expandLabel: 'databaseList.expandAllSubItems'.tr(),
                collapseLabel: 'databaseList.collapseAllSubItems'.tr(),
                onExpand: branches.any(_listCollapsed.contains)
                    ? () => changeBranches(false)
                    : null,
                onCollapse: branches.any((id) => !_listCollapsed.contains(id))
                    ? () => changeBranches(true)
                    : null,
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildGroupedGallery(
    BuildContext context, {
    required GalleryViewSettings gallerySettings,
    required bool editable,
    FieldPB? subgroupField,
    bool hideEmptySubgroups = false,
    SubItemTree? listTree,
  }) {
    final groups = _groups.where((group) {
      return (group.isVisible || group.isDefault) &&
          (!group.isDefault || !gallerySettings.hideUngrouped);
    }).toList();
    final children = <Widget>[];
    for (var index = 0; index < groups.length; index++) {
      final group = groups[index];
      final field = _gridBloc.databaseController.fieldController
          .getField(group.fieldId);
      if (field == null) continue;
      final rowCount = _groupRowCounts[group.groupId] ?? 0;
      final visibleRows = group.rows;
      final isLoading = _loadingGroupPages.contains(group.groupId) ||
          _queuedGroupIds.contains(group.groupId);
      final hasFailed = _failedGroupPages.contains(group.groupId);
      final groupChildren = <Widget>[];
      if (subgroupField != null && subgroupField.id != group.fieldId) {
        groupChildren.add(SubgroupSections<RowMetaPB>(
          key: ValueKey('gallery_subgroup_${group.groupId}'),
          controller: widget.databaseController,
          field: subgroupField,
          rows: visibleRows.toList(),
          rowId: (row) => row.id,
          // An unfilled bucket may contain rows on an unloaded page.
          // Suppress empty buckets only once the primary group is complete.
          hideEmpty: hideEmptySubgroups && _groupHasMore[group.groupId] != true,
          buildRows: (context, rows) => _buildGroupedCards(context, rows, gallerySettings),
          buildScopedRows: !_listNested || listTree == null
              ? null
              : (context, rows, bucket) {
                  final section = bucket == SubgroupModel.unknown ? null : bucket;
                  return _buildGroupedCards(
                    context,
                    rows,
                    gallerySettings,
                    groupId: group.groupId,
                    subgroup: section == null ? null : (fieldId: subgroupField.id, sectionId: section),
                    tree: section == null ? null : listTree,
                  );
                },
        ),);
      } else {
        groupChildren.add(
          _buildGroupedCards(
            context,
            visibleRows.toList(),
            gallerySettings,
            groupId: group.groupId,
            tree: _listNested ? listTree : null,
          ),
        );
      }
      if (visibleRows.isEmpty && rowCount > 0 && isLoading) {
        groupChildren.add(const Padding(
          padding: EdgeInsets.all(16),
          child: Center(child: CircularProgressIndicator.adaptive()),
        ),);
      }
      if (hasFailed) {
        groupChildren.add(Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(16, 4, 16, 12),
          child: Align(
            alignment: AlignmentDirectional.centerStart,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('databaseGallery.groupRowsLoadFailed'.tr()),
                TextButton.icon(
                  onPressed: isLoading
                      ? null
                      : () => _loadGroupPage(group.groupId, reset: true),
                  icon: const Icon(Icons.refresh),
                  label: Text('databaseGallery.retryGroupRows'.tr()),
                ),
              ],
            ),
          ),
        ),);
      } else if (_groupHasMore[group.groupId] == true && visibleRows.isNotEmpty) {
        groupChildren.add(Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(16, 4, 16, 12),
          child: Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton.icon(
              onPressed: isLoading
                  ? null
                  : () => _loadGroupPage(group.groupId),
              icon: isLoading
                  ? const SizedBox.square(
                      dimension: 16,
                      child: CircularProgressIndicator.adaptive(strokeWidth: 2),
                    )
                  : const Icon(Icons.expand_more),
              label: Text(isLoading
                  ? 'databaseGallery.loadingGroupRows'.tr()
                  : 'databaseGallery.loadMore'.tr(),),
            ),
          ),
        ),);
      }
      children.add(
        ExpansionTile(
          key: PageStorageKey<String>('gallery_group_${group.groupId}'),
          initiallyExpanded: true,
          tilePadding: const EdgeInsetsDirectional.only(start: 16, end: 8),
          title: Row(
            children: [
              Expanded(
                child: Text(
                  group.generateGroupName(_gridBloc.databaseController),
                ),
              ),
              Text('$rowCount'),
            ],
          ),
          children: groupChildren,
        ),
      );
    }

    if (editable && !(listTree != null && _listNested)) {
      children.add(Padding(
        padding: const EdgeInsetsDirectional.fromSTEB(16, 8, 16, 8),
        child: _buildCreateCard(context, compact: widget.isListView),
      ),);
    }
    if (children.isEmpty && listTree == null) {
      return Center(
        child: Text(
          widget.isListView
              ? 'databaseList.empty'.tr()
              : 'databaseGallery.empty'.tr(),
        ),
      );
    }

    final list = ListView(
      padding: const EdgeInsetsDirectional.fromSTEB(8, 8, 8, 24),
      shrinkWrap: widget.shrinkWrap,
      physics: widget.shrinkWrap ? const NeverScrollableScrollPhysics() : null,
      children: children,
    );
    if (listTree == null) return list;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _buildHierarchyControl(context),
        Expanded(child: list),
      ],
    );
  }

  Widget _buildGroupedCards(
    BuildContext context,
    List<RowMetaPB> rows,
    GalleryViewSettings gallerySettings, {
    String? groupId,
    ListSubgroupScope? subgroup,
    SubItemTree? tree,
  }) {
    if (widget.isListView) {
      final byId = {for (final row in rows) row.id: row};
      // Project only this group's validated loaded page(s), never sibling rows.
      final entries = groupId != null && tree != null
          ? _groupedListCollapse.project(tree, groupId, byId.keys, subgroup: subgroup)
          : null;
      final branches = groupId != null && tree != null
          ? tree.visibleBranches(byId.keys)
          : const <String>{};
      bool canChange() => !_rowSelectionController.isSelecting &&
          context.read<PageAccessLevelBloc>().state.isEditable;
      void changeBranches(bool collapse) {
        if (groupId == null || !canChange()) return;
        setState(() {
          _groupedListCollapse.setBranches(
            groupId,
            branches,
            collapse: collapse,
            subgroup: subgroup,
          );
        });
      }

      Widget wrapRow(RowMetaPB row, SubItemEntry? entry) {
        final card = _buildRowCard(context, row, gallerySettings: gallerySettings);
        return Padding(
          key: ValueKey(row.id),
          padding: EdgeInsetsDirectional.fromSTEB(
            16, 0, 16, _listSettings.rowDensity == ListRowDensity.comfortable ? 8 : 4,
          ),
          child: entry == null || groupId == null
              ? card
              : ListNestedSubItem(
                  depth: entry.depth,
                  expanded: !_groupedListCollapse.isCollapsed(groupId, row.id, subgroup: subgroup),
                  expandLabel: 'databaseList.expandSubItems'.tr(),
                  collapseLabel: 'databaseList.collapseSubItems'.tr(),
                  onToggle: entry.childCount == 0 ? null : () {
                    if (_rowSelectionController.isSelecting ||
                        !context.read<PageAccessLevelBloc>().state.isEditable) {
                      return;
                    }
                    setState(() => _groupedListCollapse.toggle(groupId, row.id, subgroup: subgroup));
                  },
                  child: card,
                ),
        );
      }

      return Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (groupId != null && branches.isNotEmpty && canChange())
            Padding(
              padding: const EdgeInsetsDirectional.only(start: 16, end: 16),
              child: ListHierarchyBranchButtons(
                expandLabel: 'databaseList.expandAllSubItems'.tr(),
                collapseLabel: 'databaseList.collapseAllSubItems'.tr(),
                onExpand: branches.any((id) => _groupedListCollapse.isCollapsed(
                  groupId, id, subgroup: subgroup,
                ),) ? () => changeBranches(false) : null,
                onCollapse: branches.any((id) => !_groupedListCollapse.isCollapsed(
                  groupId, id, subgroup: subgroup,
                ),) ? () => changeBranches(true) : null,
              ),
            ),
          if (entries == null)
            for (final row in rows) wrapRow(row, null)
          else
            for (final entry in entries) wrapRow(byId[entry.id]!, entry),
        ],
      );
    }
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(16, 0, 16, 8),
      child: LayoutBuilder(builder: (context, constraints) {
        final columns = ((constraints.maxWidth + 12) /
            (gallerySettings.maxCardWidth + 12)).floor().clamp(1, 12);
        final cardWidth = (constraints.maxWidth - (columns - 1) * 12) / columns;
        return Wrap(
          spacing: 12, runSpacing: 12,
          children: [
            for (final row in rows)
              SizedBox(
                width: cardWidth, height: gallerySettings.cardHeight,
                child: _buildRowCard(context, row, gallerySettings: gallerySettings),
              ),
          ],
        );
      },),
    );
  }

  void _replaceGroupSummaries(List<GroupSummaryPB> summaries) {
    final oldGroups = {
      for (final group in _groups) group.groupId: group,
    };
    final nextGroups = <GroupPB>[];
    final nextGroupIds = summaries.map((summary) => summary.groupId).toSet();
    final groupsNeedingFirstPage = <String>[];

    for (final removedGroupId in _groupRevisions.keys
        .where((groupId) => !nextGroupIds.contains(groupId))
        .toList()) {
      _groupRequestEpochs[removedGroupId] =
          (_groupRequestEpochs[removedGroupId] ?? 0) + 1;
      _loadingGroupPages.remove(removedGroupId);
      _failedGroupPages.remove(removedGroupId);
      _groupRowCounts.remove(removedGroupId);
      _groupHasMore.remove(removedGroupId);
      _groupRevisions.remove(removedGroupId);
      _groupedListCollapse.remove(removedGroupId);
      unawaited(_groupListeners.remove(removedGroupId)?.stop());
    }

    for (final summary in summaries) {
      final previousGroup = oldGroups[summary.groupId];
      final sameRevision =
          _groupRevisions[summary.groupId] == summary.revision;
      final rows = sameRevision && previousGroup != null
          ? previousGroup.rows.toList()
          : <RowMetaPB>[];
      final rowCount = summary.rowCount.clamp(0, 0x7fffffff).toInt();

      if (!sameRevision) {
        _groupRequestEpochs[summary.groupId] =
            (_groupRequestEpochs[summary.groupId] ?? 0) + 1;
        _loadingGroupPages.remove(summary.groupId);
        _failedGroupPages.remove(summary.groupId);
      }

      final group = GroupPB.create()
        ..fieldId = summary.fieldId
        ..groupId = summary.groupId
        ..isDefault = summary.isDefault
        ..isVisible = summary.isVisible
        ..rows.addAll(rows.take(rowCount));
      nextGroups.add(group);
      _groupRevisions[summary.groupId] = summary.revision;
      _groupRowCounts[summary.groupId] = rowCount;
      _groupHasMore[summary.groupId] =
          group.rows.length < rowCount;

      if (!_groupListeners.containsKey(summary.groupId)) {
        _listenToGroup(summary.groupId, group);
      }
      if (rowCount > 0 && group.rows.isEmpty) {
        groupsNeedingFirstPage.add(summary.groupId);
      }
    }

    _groups
      ..clear()
      ..addAll(nextGroups);
    _groupSummariesLoaded = true;
    _groupSummariesFailed = false;
    if (mounted) setState(() {});

    for (final groupId in groupsNeedingFirstPage) {
      _loadGroupPage(groupId);
    }
  }

  void _listenToGroup(String groupId, GroupPB group) {
    final listener = SingleGroupListener(group);
    _groupListeners[groupId] = listener;
    listener.start(
      onGroupChanged: (result) {
        result.fold(
          (_) => _invalidateGroupRows(groupId),
          (error) => Log.error(error),
        );
      },
    );
  }

  void _invalidateGroupRows(String groupId) {
    final index = _groups.indexWhere((group) => group.groupId == groupId);
    if (index == -1 || !mounted) return;

    _groupRequestEpochs[groupId] = (_groupRequestEpochs[groupId] ?? 0) + 1;
    _loadingGroupPages.remove(groupId);
    _failedGroupPages.remove(groupId);
    _groupHasMore[groupId] = (_groupRowCounts[groupId] ?? 0) > 0;
    _groups[index] = _groups[index].deepCopy()..rows.clear();
    setState(() {});
    unawaited(_refreshGroupSummaries());
  }

  Future<void> _refreshGroupSummaries() {
    if (widget.databaseController.hasUnsupportedGroupConfiguration ||
        widget.databaseController.hasUnsupportedComputedQuery) {
      _onGroupSummariesFailed(
        StateError('This view query cannot be applied to paged groups'),
      );
      return Future.value();
    }
    return _summaryRequests.run(
      load: () => DatabaseViewBackendService(
        viewId: widget.view.id,
      ).loadGroupSummaries(),
      isActive: () => mounted,
      onValue: (result) {
        result.fold(
          (summaries) => _replaceGroupSummaries(summaries.items),
          _onGroupSummariesFailed,
        );
      },
      onError: _onGroupSummariesFailed,
    );
  }

  void _onGroupSummariesFailed(error) {
    Log.error(error);
    _groupSummariesFailed = true;
    if (mounted) setState(() {});
  }

  void _loadGroupPage(String groupId, {bool reset = false}) {
    final groupIndex = _groups.indexWhere((group) => group.groupId == groupId);
    final revision = _groupRevisions[groupId];
    if (groupIndex == -1 || revision == null) return;
    if (!reset && _groupHasMore[groupId] != true) return;
    if (_loadingGroupPages.contains(groupId) ||
        !_queuedGroupIds.add(groupId)) {
      return;
    }

    if (reset) {
      _groupRequestEpochs[groupId] = (_groupRequestEpochs[groupId] ?? 0) + 1;
      _failedGroupPages.remove(groupId);
      _groups[groupIndex] = _groups[groupIndex].deepCopy()..rows.clear();
      _groupHasMore[groupId] = (_groupRowCounts[groupId] ?? 0) > 0;
    }

    _queuedGroupPages.addLast(_QueuedGroupPage(groupId, reset: reset));
    if (mounted) setState(() {});
    _pumpGroupPageQueue();
  }

  void _pumpGroupPageQueue() {
    var skippedActiveGroups = 0;
    while (mounted &&
        _activeGroupPageRequests < _maxConcurrentGroupPageRequests &&
        _queuedGroupPages.isNotEmpty &&
        skippedActiveGroups < _queuedGroupPages.length) {
      final request = _queuedGroupPages.removeFirst();
      _queuedGroupIds.remove(request.groupId);
      if (_loadingGroupPages.contains(request.groupId)) {
        _queuedGroupPages.addLast(request);
        _queuedGroupIds.add(request.groupId);
        skippedActiveGroups++;
        continue;
      }
      final groupIndex =
          _groups.indexWhere((group) => group.groupId == request.groupId);
      if (groupIndex == -1 ||
          _groupRevisions[request.groupId] == null ||
          (!request.reset && _groupHasMore[request.groupId] != true)) {
        continue;
      }
      skippedActiveGroups = 0;
      unawaited(_loadGroupPageNow(request.groupId, reset: request.reset));
    }
  }

  Future<void> _loadGroupPageNow(String groupId, {bool reset = false}) async {
    final groupIndex = _groups.indexWhere((group) => group.groupId == groupId);
    final revision = _groupRevisions[groupId];
    if (groupIndex == -1 || revision == null) return;
    if (!reset && _groupHasMore[groupId] != true) return;

    final offset = reset ? 0 : _groups[groupIndex].rows.length;
    final requestEpoch = _groupRequestEpochs[groupId] ?? 0;
    _loadingGroupPages.add(groupId);
    _activeGroupPageRequests++;
    if (mounted) setState(() {});

    try {
      final result = await DatabaseViewBackendService(
        viewId: widget.view.id,
      ).loadGroupRowsPage(
        groupId: groupId,
        offset: offset,
        limit: _groupPageSize,
        revision: revision,
      );
      if (!mounted || requestEpoch != _groupRequestEpochs[groupId]) return;

      result.fold(
        (page) {
          if (page.isStale || page.revision != revision) {
            _invalidateGroupRows(groupId);
            return;
          }

          final expectedHasMore =
              offset + page.rows.length < page.rowCount;
          if (page.groupId != groupId ||
              page.offset != offset ||
              page.limit <= 0 ||
              page.limit > _groupPageSize ||
              page.rows.length > page.limit ||
              page.rows.length > _groupPageSize ||
              page.rowCount < 0 ||
              page.rowCount < offset + page.rows.length ||
              (page.hasMore && page.rows.isEmpty) ||
              page.hasMore != expectedHasMore) {
            Log.error('Invalid group rows page response for $groupId');
            _failedGroupPages.add(groupId);
            return;
          }

          final currentIndex =
              _groups.indexWhere((group) => group.groupId == groupId);
          if (currentIndex == -1) return;
          final currentRows = _groups[currentIndex].rows.toList();
          final rowIds = currentRows.map((row) => row.id).toSet();
          currentRows.addAll(
            page.rows.where((row) => rowIds.add(row.id)),
          );
          final updatedGroup = _groups[currentIndex].deepCopy();
          updatedGroup.rows
            ..clear()
            ..addAll(currentRows);
          _groups[currentIndex] = updatedGroup;
          _groupRowCounts[groupId] =
              page.rowCount.clamp(0, 0x7fffffff).toInt();
          _groupHasMore[groupId] = page.hasMore;
          _failedGroupPages.remove(groupId);
        },
        (error) {
          Log.error(error);
          _failedGroupPages.add(groupId);
        },
      );
    } catch (error) {
      Log.error(error);
      if (mounted && requestEpoch == _groupRequestEpochs[groupId]) {
        _failedGroupPages.add(groupId);
      }
    } finally {
      _activeGroupPageRequests--;
      if (mounted && requestEpoch == _groupRequestEpochs[groupId]) {
        _loadingGroupPages.remove(groupId);
        setState(() {});
      }
      _pumpGroupPageQueue();
    }
  }

  Widget _buildRowCard(
    BuildContext context,
    RowMetaPB rowMeta, {
    required GalleryViewSettings gallerySettings,
  }) {
    final databaseController = _gridBloc.databaseController;
    final selectionController = GridRowSelectionScope.maybeOf(context);
    final isSelecting = selectionController?.isSelecting == true;
    final isSelected =
        selectionController?.selectedRowIds.contains(rowMeta.id) == true;
    final comfortableListRow =
        widget.isListView &&
        _listSettings.rowDensity == ListRowDensity.comfortable;
    final minRowHeight = !widget.isListView
        ? 0.0
        : UniversalPlatform.isMobile
            ? (comfortableListRow ? 56.0 : 48.0)
            : (comfortableListRow ? 44.0 : 36.0);

    final card = RowCard(
      key: ValueKey('gallery_row_${rowMeta.id}'),
      fieldController: databaseController.fieldController,
      rowMeta: rowMeta,
      viewId: widget.view.id,
      rowCache: _gridBloc.rowCache,
      isEditing: false,
      cellBuilder: CardCellBuilder(databaseController: databaseController),
      onTap: (_) {
        if (isSelecting) {
          selectionController!.toggle(rowMeta.id);
        } else {
          _openRow(context, rowMeta.id);
        }
      },
      onStartEditing: () {},
      onEndEditing: () {},
      styleConfiguration: RowCardStyleConfiguration(
        cellStyleMap: desktopBoardCardCellStyleMap(context),
        showAccessory: false,
        cardPadding: EdgeInsets.symmetric(
          horizontal: widget.isListView ? 8 : 10,
          vertical: widget.isListView ? (comfortableListRow ? 8 : 4) : 10,
        ),
        hoverStyle: HoverStyle(
          hoverColor: Theme.of(context).hoverColor,
          foregroundColorOnHover: AFThemeExtension.of(context).onBackground,
        ),
      ),
      userProfile: _gridBloc.userProfile,
      isCompact: widget.isListView,
      showCover: widget.isListView
          ? _listSettings.cardPreview == ListCardPreviewMode.cover
          : gallerySettings.showPageCover,
      showDocumentPreview: widget.isListView
          ? _listSettings.cardPreview == ListCardPreviewMode.content ||
              _listSettings.cardPreview == ListCardPreviewMode.image
          : gallerySettings.showDocumentPreview,
      compactDocumentPreview: widget.isListView,
      galleryImagePreview: widget.isListView
          ? _listSettings.cardPreview == ListCardPreviewMode.image
          : gallerySettings.previewMode == GalleryPreviewMode.image,
      documentPreviewRevision: _previewRevisions[rowMeta.id] ?? 0,
      visiblePropertyIds: gallerySettings.visiblePropertyIds,
      forcePrimary: true,
    );
    final colorFieldId = widget.isListView ? _listSettings.colorFieldId : null;
    final colorField = colorFieldId == null
        ? null
        : databaseController.fieldController.getField(colorFieldId);
    final Widget rowCard = colorField?.fieldType == FieldType.Checkbox
        ? ListRowCheckboxConditionalColor(
            key: ValueKey((databaseController, widget.view.id, rowMeta.id, colorFieldId)),
            databaseController: databaseController,
            rowId: rowMeta.id,
            fieldId: colorField!.id,
            matchUnchecked: _listSettings.colorUnchecked,
            child: card,
          )
        : colorField != null &&
            (colorField.fieldType == FieldType.SingleSelect ||
                colorField.fieldType == FieldType.MultiSelect)
        ? ListRowConditionalColor(
            key: ValueKey('${widget.view.id}_${rowMeta.id}_$colorFieldId'),
            databaseController: databaseController,
            rowId: rowMeta.id,
            fieldId: colorField.id,
            child: card,
          )
        : card;

    return Row(
      children: [
        SizedBox(
          width: isSelecting ? (UniversalPlatform.isMobile ? 48 : 40) : 0,
          height: isSelecting ? 48 : 0,
          child: isSelecting
              ? Center(
                  child: Checkbox.adaptive(
                    value: isSelected,
                    semanticLabel: 'grid.row.selectRow'.tr(),
                    visualDensity: UniversalPlatform.isMobile
                        ? VisualDensity.standard
                        : VisualDensity.compact,
                    materialTapTargetSize: UniversalPlatform.isMobile
                        ? MaterialTapTargetSize.padded
                        : MaterialTapTargetSize.shrinkWrap,
                    onChanged: (_) => selectionController!.toggle(rowMeta.id),
                  ),
                )
              : null,
        ),
        Expanded(
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: minRowHeight),
            child: rowCard,
          ),
        ),
      ],
    );
  }

  Widget _buildCreateCard(BuildContext context, {bool compact = false}) {
    final colors = Theme.of(context).colorScheme;
    return Material(
      color: Theme.of(context).colorScheme.surface,
      shape: RoundedRectangleBorder(
        side: BorderSide(color: AFThemeExtension.of(context).borderColor),
        borderRadius: BorderRadius.circular(6),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(6),
        onTap: () => context
            .read<GridBloc>()
            .add(const GridEvent.createRow(openRowDetail: true)),
        child: compact
            ? SizedBox(
                height: 44,
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(Icons.add, color: colors.primary, size: 18),
                    const SizedBox(width: 8),
                    Text('databaseGallery.newPage'.tr()),
                  ],
                ),
              )
            : Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.add, color: colors.primary),
                    const SizedBox(height: 8),
                    Text('databaseGallery.newPage'.tr()),
                  ],
                ),
              ),
      ),
    );
  }

  Widget _buildLoadMoreCard(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Center(
      child: FlowyButton(
        text: FlowyText(
          'databaseGallery.loadMore'.tr(),
          color: colors.primary,
        ),
        leftIcon: Icon(Icons.expand_more, color: colors.primary),
        onTap: () =>
            context.read<GridBloc>().add(const GridEvent.loadMoreRows()),
      ),
    );
  }

  void _onGridStateChanged(BuildContext context, GridState state) {
    state.loadingState.whenOrNull(
      finish: (result) {
        result.fold(
          (_) {
            if (!_didRequestInitialGroupSummaries) {
              _didRequestInitialGroupSummaries = true;
              unawaited(_refreshGroupSummaries());
            }

            if (widget.initialRowId != null && !_didOpenInitialRow) {
              _didOpenInitialRow = true;
              _openRow(context, widget.initialRowId!);
            }

            if (state.openRowDetail && state.createdRow != null) {
              _openRow(context, state.createdRow!.id);
              context.read<GridBloc>().add(const GridEvent.resetCreatedRow());
            }
          },
          (_) {},
        );
      },
    );
  }

  void _openRow(BuildContext context, String rowId) {
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!context.mounted || !mounted) return;
      final rowCache = context.read<GridBloc>().rowCache;
      final rowMeta = rowCache.getRow(rowId)?.rowMeta;
      if (rowMeta == null) return;
      final gallerySettings = GalleryViewSettings.fromExtra(_galleryExtra);

      if (gallerySettings.openMode == DatabasePageOpenMode.fullPage) {
        if (UniversalPlatform.isMobile) {
          await context.push(
            MobileRowDetailPage.routeName,
            extra: {
              MobileRowDetailPage.argRowId: rowMeta.id,
              MobileRowDetailPage.argDatabaseController:
                  context.read<GridBloc>().databaseController,
            },
          );
          if (mounted) _refreshPreview(rowId);
          return;
        }

        if (await _openDatabasePage(context, rowMeta)) return;
      }

      if (!context.mounted || !mounted) return;
      final workspaceBloc = context.read<UserWorkspaceBloc>();
      final gridBloc = context.read<GridBloc>();
      unawaited(
        FlowyOverlay.show(
          context: context,
          builder: (_) => BlocProvider.value(
            value: workspaceBloc,
            child: RowDetailPage(
              databaseController: gridBloc.databaseController,
              rowController: RowController(
                viewId: widget.view.id,
                rowMeta: rowMeta,
                rowCache: rowCache,
              ),
              userProfile: gridBloc.userProfile,
              sidePeek: gallerySettings.openMode == DatabasePageOpenMode.side &&
                  !UniversalPlatform.isMobile,
            ),
          ),
        ).then((_) {
          if (mounted) _refreshPreview(rowId);
        }),
      );
    });
  }

  Future<bool> _openDatabasePage(
    BuildContext context,
    RowMetaPB rowMeta,
  ) async {
    try {
      final currentViewResult = await ViewBackendService.getView(widget.view.id);
      final currentView = currentViewResult.fold((view) => view, (_) => null);
      if (currentView == null || currentView.isLocked) return false;

      final accessRepository = RustPageAccessLevelRepositoryImpl();
      Future<bool> canWrite(String viewId) async {
        final access = await accessRepository.getAccessLevel(
          viewId,
          failOnLookupError: true,
        );
        return access.fold(
          (level) => level == ShareAccessLevel.fullAccess ||
              level == ShareAccessLevel.readAndWrite,
          (_) => false,
        );
      }

      if (!await canWrite(widget.view.id)) return false;
      final latestRowResult =
          await RowBackendService(viewId: widget.view.id).getRowMeta(rowMeta.id);
      final latestRow = latestRowResult.fold((row) => row, (_) => null);
      if (latestRow == null ||
          latestRow.documentId.isEmpty ||
          latestRow.isDocumentEmpty ||
          latestRow.documentId != rowMeta.documentId) {
        return false;
      }

      final databaseResult = await DatabaseViewBackendService(
        viewId: widget.view.id,
      ).getDatabaseId();
      final databaseId = databaseResult.fold((id) => id, (_) => null);
      if (databaseId == null) return false;

      final documentResult = await ViewBackendService.getView(
        latestRow.documentId,
      );
      final document = documentResult.fold((view) => view, (_) => null);
      if (document == null || document.isLocked ||
          !await canWrite(latestRow.documentId)) {
        return false;
      }

      final freshRowResult =
          await RowBackendService(viewId: widget.view.id).getRowMeta(rowMeta.id);
      final freshRow = freshRowResult.fold((row) => row, (_) => null);
      final freshViewResult = await ViewBackendService.getView(widget.view.id);
      final freshView = freshViewResult.fold((view) => view, (_) => null);
      if (!mounted || !context.mounted || freshRow == null ||
          freshRow.documentId != latestRow.documentId || freshView == null ||
          freshView.isLocked || !await canWrite(widget.view.id)) {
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

  void _refreshPreview(String rowId) {
    setState(() {
      _previewRevisions[rowId] = (_previewRevisions[rowId] ?? 0) + 1;
    });
  }
}

class _QueuedGroupPage {
  const _QueuedGroupPage(this.groupId, {this.reset = false});

  final String groupId;
  final bool reset;
}
