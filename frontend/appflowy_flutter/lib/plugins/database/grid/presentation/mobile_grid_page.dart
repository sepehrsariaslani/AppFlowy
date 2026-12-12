import 'package:appflowy/plugins/database/grid/presentation/grid_inline_sub_items.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/mobile/presentation/database/card/card_detail/mobile_card_detail_screen.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/forms/form_standalone_metadata.dart';
import 'package:appflowy/plugins/database/forms/presentation/standalone_form_page.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/chart_page.dart';
import 'package:appflowy/plugins/database/grid/presentation/dashboard_page.dart';
import 'package:appflowy/plugins/database/grid/presentation/gallery_page.dart';
import 'package:appflowy/plugins/database/grid/presentation/feed_page.dart';
import 'package:appflowy/plugins/database/grid/presentation/map_page.dart';
import 'package:appflowy/plugins/database/grid/presentation/timeline_page.dart';
import 'package:appflowy/plugins/database/tab_bar/tab_bar_view.dart';
import 'package:appflowy/shared/flowy_error_page.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/workspace/application/action_navigation/action_navigation_bloc.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/protobuf.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:linked_scroll_controller/linked_scroll_controller.dart';

import 'grid_scroll.dart';
import 'grid_row_selection.dart';
import 'grid_sub_items.dart';
import 'grid_task_dependencies.dart';
import 'grid_sprints.dart';
import 'layout/sizes.dart';
import 'widgets/header/mobile_grid_header.dart';
import 'widgets/mobile_fab.dart';
import 'widgets/row/mobile_row.dart';

class MobileGridTabBarBuilderImpl extends DatabaseTabBarItemBuilder {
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
        tableBuilder: (_) => MobileGridPage(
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

    return MobileGridPage(
      key: _makeValueKey(controller),
      view: view,
      databaseController: controller,
      initialRowId: initialRowId,
      shrinkWrap: shrinkWrap,
    );
  }

  @override
  Widget settingBar(BuildContext context, DatabaseController controller) =>
      const SizedBox.shrink();

  @override
  Widget settingBarExtension(
    BuildContext context,
    DatabaseController controller,
  ) =>
      const SizedBox.shrink();

  ValueKey _makeValueKey(DatabaseController controller) {
    return ValueKey(controller.viewId);
  }
}

class MobileGridPage extends StatefulWidget {
  const MobileGridPage({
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
  State<MobileGridPage> createState() => _MobileGridPageState();
}

class _MobileGridPageState extends State<MobileGridPage> {
  bool _didOpenInitialRow = false;

  @override
  Widget build(BuildContext context) {
    return MultiBlocProvider(
      providers: [
        BlocProvider<ActionNavigationBloc>.value(
          value: getIt<ActionNavigationBloc>(),
        ),
        BlocProvider<GridBloc>(
          create: (context) => GridBloc(
            view: widget.view,
            databaseController: widget.databaseController,
          )..add(const GridEvent.initial()),
        ),
      ],
      child: BlocBuilder<GridBloc, GridState>(
        builder: (context, state) {
          return state.loadingState.map(
            loading: (_) =>
                const Center(child: CircularProgressIndicator.adaptive()),
            finish: (result) {
              _openRow(context, widget.initialRowId, true);
              return result.successOrFail.fold(
                (_) => GridPageContent(
                  view: widget.view,
                  shrinkWrap: widget.shrinkWrap,
                ),
                (err) => Center(
                  child: AppFlowyErrorPage(
                    error: err,
                  ),
                ),
              );
            },
            idle: (_) => const SizedBox.shrink(),
          );
        },
      ),
    );
  }

  void _openRow(
    BuildContext context,
    String? rowId, [
    bool initialRow = false,
  ]) {
    if (rowId != null && (!initialRow || (initialRow && !_didOpenInitialRow))) {
      _didOpenInitialRow = initialRow;

      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || !context.mounted) return;
        context.push(
          MobileRowDetailPage.routeName,
          extra: {
            MobileRowDetailPage.argRowId: rowId,
            MobileRowDetailPage.argDatabaseController:
                widget.databaseController,
          },
        );
      });
    }
  }
}

class GridPageContent extends StatefulWidget {
  const GridPageContent({
    super.key,
    required this.view,
    this.shrinkWrap = false,
  });

  final ViewPB view;
  final bool shrinkWrap;

  @override
  State<GridPageContent> createState() => _GridPageContentState();
}

class _GridPageContentState extends State<GridPageContent> {
  final _rowSelectionController = GridRowSelectionController();
  final _scrollController = GridScrollController(
    scrollGroupController: LinkedScrollControllerGroup(),
  );
  late final ScrollController contentScrollController;
  late final ScrollController reorderableController;

  @override
  void initState() {
    super.initState();
    contentScrollController = _scrollController.linkHorizontalController();
    reorderableController = _scrollController.linkHorizontalController();
  }

  @override
  void dispose() {
    _scrollController.dispose();
    _rowSelectionController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isEditable =
        context.watch<PageAccessLevelBloc?>()?.state.isEditable ?? false;
    return GridRowSelectionScope(
      controller: _rowSelectionController,
      child: GridInlineSubItems(
        key: ValueKey(widget.view.id),
        viewId: widget.view.id,
        allowFlat: !widget.shrinkWrap && isEditable,
        child: BlocListener<GridBloc, GridState>(
          listenWhen: (previous, current) =>
              previous.rowInfos != current.rowInfos,
          listener: (_, state) => _rowSelectionController.retainRows(
            state.rowInfos.map((row) => row.rowId).toSet(),
          ),
          child: BlocListener<GridBloc, GridState>(
            listenWhen: (previous, current) =>
                previous.createdRow != current.createdRow,
            listener: (context, state) {
              if (state.createdRow == null || !state.openRowDetail) {
                return;
              }
              final bloc = context.read<GridBloc>();
              context.push(
                MobileRowDetailPage.routeName,
                extra: {
                  MobileRowDetailPage.argRowId: state.createdRow!.id,
                  MobileRowDetailPage.argDatabaseController:
                      bloc.databaseController,
                },
              );
              bloc.add(const GridEvent.resetCreatedRow());
            },
            child: Stack(
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (!widget.shrinkWrap) const GridSubItemDisplayButton(),
                    if (!widget.shrinkWrap)
                      GridRowSelectionToolbar(
                        controller: _rowSelectionController,
                      ),
                    if (!widget.shrinkWrap)
                      GridSubItemsButton(onOpenRow: (id) {
                        final bloc = context.read<GridBloc>();
                        context.push(MobileRowDetailPage.routeName, extra: {
                          MobileRowDetailPage.argRowId: id,
                          MobileRowDetailPage.argDatabaseController:
                              bloc.databaseController,
                        },);
                      },),
                    if (!widget.shrinkWrap) const GridTaskDependenciesButton(),
                    if (!widget.shrinkWrap) const GridSprintsButton(),
                    _GridHeader(
                      contentScrollController: contentScrollController,
                      reorderableController: reorderableController,
                    ),
                    _GridRows(
                      viewId: widget.view.id,
                      scrollController: _scrollController,
                    ),
                  ],
                ),
                if (!widget.shrinkWrap && isEditable)
                  PositionedDirectional(
                    bottom: 16,
                    end: 16,
                    child: Builder(builder: (context) =>
                        InlineSubItemsScope.watch(context)?.include == SubItemInclude.children
                            ? const SizedBox.shrink()
                            : getGridFabs(context),),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _GridHeader extends StatelessWidget {
  const _GridHeader({
    required this.contentScrollController,
    required this.reorderableController,
  });

  final ScrollController contentScrollController;
  final ScrollController reorderableController;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<GridBloc, GridState>(
      builder: (context, state) {
        return MobileGridHeader(
          viewId: state.viewId,
          contentScrollController: contentScrollController,
          reorderableController: reorderableController,
        );
      },
    );
  }
}

class _GridRows extends StatelessWidget {
  const _GridRows({
    required this.viewId,
    required this.scrollController,
  });

  final String viewId;
  final GridScrollController scrollController;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<GridBloc, GridState>(
      buildWhen: (previous, current) => previous.fields != current.fields,
      builder: (context, state) {
        final selectionController = GridRowSelectionScope.maybeOf(context);
        final leadingPadding = selectionController?.isSelecting == true
            ? GridRowSelectionController.selectionLeadingWidth
            : null;
        final double contentWidth = getMobileGridContentWidth(
          state.fields,
          leadingPadding: leadingPadding,
        );
        return Flexible(
          child: _WrapScrollView(
            scrollController: scrollController,
            contentWidth: contentWidth,
            child: BlocBuilder<GridBloc, GridState>(
              buildWhen: (previous, current) => current.reason.maybeWhen(
                reorderRows: () => true,
                reorderSingleRow: (reorderRow, rowInfo) => true,
                delete: (item) => true,
                insert: (item) => true,
                orElse: () => false,
              ),
              builder: (context, state) {
                final behavior = ScrollConfiguration.of(context).copyWith(
                  scrollbars: false,
                  physics: const ClampingScrollPhysics(),
                );
                return ScrollConfiguration(
                  behavior: behavior,
                  child: _renderList(context, state),
                );
              },
            ),
          ),
        );
      },
    );
  }

  Widget _renderList(
    BuildContext context,
    GridState state,
  ) {
    final editable =
        context.watch<PageAccessLevelBloc?>()?.state.isEditable ?? false;
    final isSelecting =
        GridRowSelectionScope.maybeOf(context)?.isSelecting ?? false;
    final subItemScope = InlineSubItemsScope.watch(context);
    final hierarchy = subItemScope?.notifier;
    final canReorder = editable &&
        state.reorderable &&
        !isSelecting &&
        hierarchy?.hasHierarchy != true;
    final rowsById = {for (final row in state.rowInfos) row.rowId: row};
    final include = subItemScope?.include ?? SubItemInclude.all;
    final projected = subItemScope?.project(rowsById.keys) ??
        rowsById.keys.map((id) => SubItemEntry(id, 0, 0)).toList();
    final children = projected.mapIndexed((index, entry) {
      final rowInfo = rowsById[entry.id]!;
      final row = _renderRow(
        context,
        rowInfo.rowId,
        isDraggable: canReorder,
        index: index,
      );
      final child = include == SubItemInclude.parents
          ? InlineSubItemCount(count: entry.childCount, child: row)
          : row;
      return canReorder
          ? ReorderableDelayedDragStartListener(
              key: ValueKey(rowInfo.rowMeta.id),
              index: index,
              child: child,
            )
          : KeyedSubtree(key: ValueKey(rowInfo.rowMeta.id), child: child);
    }).toList();

    return ReorderableListView.builder(
      scrollController: scrollController.verticalController,
      buildDefaultDragHandles: false,
      shrinkWrap: true,
      proxyDecorator: (child, index, animation) => Material(
        color: Colors.transparent,
        child: child,
      ),
      onReorder: (fromIndex, newIndex) {
        if (context.read<PageAccessLevelBloc?>()?.state.isEditable != true ||
            !context.read<GridBloc>().state.reorderable ||
            isSelecting ||
            hierarchy?.hasHierarchy == true) {
          return;
        }
        final toIndex = newIndex > fromIndex ? newIndex - 1 : newIndex;
        if (fromIndex == toIndex) {
          return;
        }
        context.read<GridBloc>().add(GridEvent.moveRow(fromIndex, toIndex));
      },
      itemCount: children.length,
      itemBuilder: (context, index) => children[index],
      footer: editable && include != SubItemInclude.children
          ? Padding(
              padding: GridSize.footerContentInsets,
              child: _AddRowButton(),
            )
          : null,
    );
  }

  Widget _renderRow(
    BuildContext context,
    RowId rowId, {
    int? index,
    required bool isDraggable,
    Animation<double>? animation,
  }) {
    final rowMeta = context
        .read<GridBloc>()
        .databaseController
        .rowCache
        .getRow(rowId)
        ?.rowMeta;

    if (rowMeta == null) {
      Log.warn('RowMeta is null for rowId: $rowId');
      return const SizedBox.shrink();
    }

    final databaseController = context.read<GridBloc>().databaseController;

    Widget child = MobileGridRow(
      key: ValueKey(rowMeta.id),
      rowId: rowId,
      isDraggable: isDraggable,
      databaseController: databaseController,
      openDetailPage: (context) {
        context.push(
          MobileRowDetailPage.routeName,
          extra: {
            MobileRowDetailPage.argRowId: rowId,
            MobileRowDetailPage.argDatabaseController: databaseController,
          },
        );
      },
    );

    if (animation != null) {
      child = SizeTransition(
        sizeFactor: animation,
        child: child,
      );
    }

    final isEditable =
        context.watch<PageAccessLevelBloc?>()?.state.isEditable ?? false;
    if (!isEditable) {
      child = IgnorePointer(
        child: child,
      );
    }

    return child;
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
    return SingleChildScrollView(
      controller: scrollController.horizontalController,
      scrollDirection: Axis.horizontal,
      child: SizedBox(
        width: contentWidth,
        child: child,
      ),
    );
  }
}

class _AddRowButton extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final borderSide = BorderSide(
      color: Theme.of(context).dividerColor,
    );
    const radius = BorderRadius.only(
      bottomLeft: Radius.circular(24),
      bottomRight: Radius.circular(24),
    );
    final decoration = BoxDecoration(
      borderRadius: radius,
      border: BorderDirectional(
        start: borderSide,
        end: borderSide,
        bottom: borderSide,
      ),
    );
    return Container(
      height: 54,
      decoration: decoration,
      child: FlowyButton(
        text: FlowyText(
          LocaleKeys.grid_row_newRow.tr(),
          fontSize: 15,
          color: Theme.of(context).hintColor,
        ),
        margin: const EdgeInsets.symmetric(horizontal: 20.0),
        radius: radius,
        hoverColor: AFThemeExtension.of(context).lightGreyHover,
        onTap: () {
          if (context.read<PageAccessLevelBloc?>()?.state.isEditable != true) {
            return;
          }
          context.read<GridBloc>().add(const GridEvent.createRow());
        },
        leftIcon: FlowySvg(
          FlowySvgs.add_s,
          color: Theme.of(context).hintColor,
          size: const Size.square(18),
        ),
        leftIconSize: const Size.square(18),
      ),
    );
  }
}

double getMobileGridContentWidth(
  List<FieldInfo> fields, {
  double? leadingPadding,
}) {
  final visibleFields = fields.where(
    (field) => field.visibility != FieldVisibility.AlwaysHidden,
  );
  final horizontalPadding = leadingPadding ?? GridSize.horizontalHeaderPadding;
  return (visibleFields.length + 1) * 200 + horizontalPadding * 2;
}
