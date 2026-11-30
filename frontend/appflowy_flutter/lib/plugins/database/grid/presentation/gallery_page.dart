import 'dart:async';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/mobile/presentation/database/card/card_detail/mobile_card_detail_screen.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/board/application/group_controller.dart';
import 'package:appflowy/plugins/database/board/group_ext.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_row_selection.dart';
import 'package:appflowy/plugins/database/widgets/card/card.dart';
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
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flowy_infra_ui/style_widget/hover.dart';
import 'package:flutter/material.dart' hide Card;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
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
  final _rowSelectionController = GridRowSelectionController();

  late final GridBloc _gridBloc = GridBloc(
    view: widget.view,
    databaseController: widget.databaseController,
    shrinkWrapped: widget.shrinkWrap,
  )..add(const GridEvent.initial());
  bool _didOpenInitialRow = false;
  final _previewRevisions = <String, int>{};
  final List<GroupPB> _groups = [];
  final Map<String, GroupController> _groupControllers = {};
  final Map<String, int> _groupVisibleCounts = {};
  late String _galleryExtra = widget.view.extra;
  late ListViewSettings _listSettings =
      ListViewSettings.fromExtra(widget.view.extra);
  late final ViewListener _viewListener = ViewListener(viewId: widget.view.id);
  late final GroupCallbacks _groupCallbacks = GroupCallbacks(
    onGroupByField: _replaceGroups,
    onUpdateGroup: _updateGroups,
    onDeleteGroup: _deleteGroups,
    onInsertGroup: _insertGroup,
  );

  @override
  void initState() {
    super.initState();
    widget.databaseController.addListener(onGroupChanged: _groupCallbacks);
    _viewListener.start(onViewUpdated: (view) {
      if (!mounted || view.id != widget.view.id || view.extra == _galleryExtra) return;
      setState(() {
        _galleryExtra = view.extra;
        _listSettings = ListViewSettings.fromExtra(view.extra);
      });
    });
  }

  @override
  void didUpdateWidget(covariant GalleryPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.view.extra != widget.view.extra) {
      _galleryExtra = widget.view.extra;
      _listSettings = ListViewSettings.fromExtra(widget.view.extra);
    }
  }

  @override
  void dispose() {
    widget.databaseController.removeListener(onGroupChanged: _groupCallbacks);
    for (final controller in _groupControllers.values) {
      unawaited(controller.dispose());
    }
    _groupControllers.clear();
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
                  final gallery = _buildGallery(context, state);
                  if (widget.shrinkWrap) return gallery;
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      GridRowSelectionToolbar(
                        controller: _rowSelectionController,
                      ),
                      Expanded(child: gallery),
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

  Widget _buildGallery(BuildContext context, GridState state) {
    final gallerySettings = GalleryViewSettings.fromExtra(_galleryExtra);
    final editable = context.watch<PageAccessLevelBloc>().state.isEditable;
    final rows = state.rowInfos.take(state.visibleRows).toList();
    if (_groups.isNotEmpty) {
      return _buildGroupedGallery(
        context,
        gallerySettings: gallerySettings,
        editable: editable,
      );
    }
    final showCreateCard = editable;
    final showLoadMoreCard = state.visibleRows < state.rowInfos.length;
    final itemCount =
        rows.length + (showCreateCard ? 1 : 0) + (showLoadMoreCard ? 1 : 0);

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
      return ListView.separated(
        padding: const EdgeInsetsDirectional.fromSTEB(16, 12, 16, 24),
        shrinkWrap: widget.shrinkWrap,
        physics:
            widget.shrinkWrap ? const NeverScrollableScrollPhysics() : null,
        itemCount: itemCount,
        separatorBuilder: (_, __) => SizedBox(height: rowSpacing),
        itemBuilder: (context, index) {
          if (index < rows.length) {
            final rowMeta =
                _gridBloc.rowCache.getRow(rows[index].rowId)?.rowMeta;
            if (rowMeta == null) return const SizedBox.shrink();
            return _buildRowCard(
              context,
              rowMeta,
              gallerySettings: gallerySettings,
            );
          }

          final actionIndex = index - rows.length;
          if (showCreateCard && actionIndex == 0) {
            return _buildCreateCard(context, compact: true);
          }

          return _buildLoadMoreCard(context);
        },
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

  Widget _buildGroupedGallery(
    BuildContext context, {
    required GalleryViewSettings gallerySettings,
    required bool editable,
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
      final visibleCount = (_groupVisibleCounts[group.groupId] ?? _groupPageSize)
          .clamp(0, group.rows.length)
          .toInt();
      final visibleRows = group.rows.take(visibleCount).toList();
      final groupChildren = <Widget>[];
      if (widget.isListView) {
        groupChildren.addAll(visibleRows.map((rowMeta) => Padding(
              padding: EdgeInsetsDirectional.fromSTEB(
                16,
                0,
                16,
                _listSettings.rowDensity == ListRowDensity.comfortable ? 8 : 4,
              ),
              child: _buildRowCard(
                context,
                rowMeta,
                gallerySettings: gallerySettings,
              ),
            )));
      } else {
        groupChildren.add(LayoutBuilder(
          builder: (context, constraints) {
            final columns = ((constraints.maxWidth + 12) /
                    (gallerySettings.maxCardWidth + 12))
                .floor()
                .clamp(1, 12);
            final cardWidth =
                (constraints.maxWidth - (columns - 1) * 12) / columns;
            return Padding(
              padding: const EdgeInsetsDirectional.fromSTEB(16, 0, 16, 8),
              child: Wrap(
                spacing: 12,
                runSpacing: 12,
                children: [
                  for (final rowMeta in visibleRows)
                    SizedBox(
                      width: cardWidth,
                      height: gallerySettings.cardHeight,
                      child: _buildRowCard(
                        context,
                        rowMeta,
                        gallerySettings: gallerySettings,
                      ),
                    ),
                ],
              ),
            );
          },
        ));
      }
      if (visibleCount < group.rows.length) {
        groupChildren.add(Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(16, 4, 16, 12),
          child: Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton.icon(
              onPressed: () => setState(() {
                _groupVisibleCounts[group.groupId] =
                    visibleCount + _groupPageSize;
              }),
              icon: const Icon(Icons.expand_more),
              label: Text('databaseGallery.loadMore'.tr()),
            ),
          ),
        ));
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
              Text('${group.rows.length}'),
            ],
          ),
          children: groupChildren,
        ),
      );
    }

    if (editable) {
      children.add(Padding(
        padding: const EdgeInsetsDirectional.fromSTEB(16, 8, 16, 8),
        child: _buildCreateCard(context, compact: widget.isListView),
      ));
    }
    if (children.isEmpty) {
      return Center(
        child: Text(
          widget.isListView
              ? 'databaseList.empty'.tr()
              : 'databaseGallery.empty'.tr(),
        ),
      );
    }

    return ListView(
      padding: const EdgeInsetsDirectional.fromSTEB(8, 8, 8, 24),
      shrinkWrap: widget.shrinkWrap,
      physics: widget.shrinkWrap ? const NeverScrollableScrollPhysics() : null,
      children: children,
    );
  }

  void _replaceGroups(List<GroupPB> groups) {
    for (final controller in _groupControllers.values) {
      unawaited(controller.dispose());
    }
    _groupControllers.clear();
    _groups
      ..clear()
      ..addAll(groups);
    final groupIds = groups.map((group) => group.groupId).toSet();
    _groupVisibleCounts.removeWhere((groupId, _) => !groupIds.contains(groupId));
    for (final group in groups) {
      _listenToGroup(group);
    }
    if (mounted) setState(() {});
  }

  void _listenToGroup(GroupPB group) {
    late final GroupController controller;
    controller = GroupController(
      group: group,
      delegate: _GalleryGroupControllerDelegate(),
      onGroupChanged: (updatedGroup) {
        if (!identical(_groupControllers[group.groupId], controller)) return;
        final index = _groups.indexWhere(
          (existing) => existing.groupId == updatedGroup.groupId,
        );
        if (index == -1) return;
        _groups[index] = updatedGroup;
        if (mounted) setState(() {});
      },
    );
    _groupControllers[group.groupId] = controller;
    controller.startListening();
  }

  void _updateGroups(List<GroupPB> groups) {
    for (final group in groups) {
      final index = _groups.indexWhere(
        (existing) => existing.groupId == group.groupId,
      );
      if (index != -1) {
        _groups[index] = group;
        _groupControllers[group.groupId]?.group = group;
      }
    }
    if (mounted) setState(() {});
  }

  void _deleteGroups(List<String> groupIds) {
    for (final groupId in groupIds) {
      unawaited(_groupControllers.remove(groupId)?.dispose());
    }
    _groups.removeWhere((group) => groupIds.contains(group.groupId));
    for (final groupId in groupIds) {
      _groupVisibleCounts.remove(groupId);
    }
    if (mounted) setState(() {});
  }

  void _insertGroup(InsertedGroupPB inserted) {
    final index = inserted.index.clamp(0, _groups.length).toInt();
    _groups.insert(index, inserted.group);
    _listenToGroup(inserted.group);
    if (mounted) setState(() {});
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
      showCover: !widget.isListView && gallerySettings.showPageCover,
      showDocumentPreview:
          !widget.isListView && gallerySettings.showDocumentPreview,
      galleryImagePreview: !widget.isListView &&
          gallerySettings.previewMode == GalleryPreviewMode.image,
      documentPreviewRevision: _previewRevisions[rowMeta.id] ?? 0,
      visiblePropertyIds: gallerySettings.visiblePropertyIds,
      forcePrimary: true,
    );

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
            child: card,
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
    final currentRowIds = state.rowInfos.map((rowInfo) => rowInfo.rowId).toSet()
      ..addAll(_groups.expand((group) => group.rows.map((row) => row.id)));
    _rowSelectionController.retainRows(currentRowIds);
    state.loadingState.whenOrNull(
      finish: (result) {
        result.fold(
          (_) {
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
      if (!mounted) return;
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

      unawaited(
        FlowyOverlay.show(
          context: context,
          builder: (_) => BlocProvider.value(
            value: context.read<UserWorkspaceBloc>(),
            child: RowDetailPage(
              databaseController: context.read<GridBloc>().databaseController,
              rowController: RowController(
                viewId: widget.view.id,
                rowMeta: rowMeta,
                rowCache: rowCache,
              ),
              userProfile: context.read<GridBloc>().userProfile,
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

class _GalleryGroupControllerDelegate implements GroupControllerDelegate {
  @override
  bool hasGroup(String groupId) => true;

  @override
  void removeRow(GroupPB group, RowId rowId) {}

  @override
  void insertRow(GroupPB group, RowMetaPB row, int? index) {}

  @override
  void updateRow(GroupPB group, RowMetaPB row) {}

  @override
  void addNewRow(GroupPB group, RowMetaPB row, int? index) {}
}
