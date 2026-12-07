import 'package:appflowy/plugins/database/grid/presentation/grid_inline_sub_items.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import "package:appflowy/generated/locale_keys.g.dart";
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/domain/sort_service.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_row_selection.dart';
import 'package:appflowy/plugins/database/grid/application/row/row_bloc.dart';
import 'package:appflowy/plugins/database/tab_bar/tab_bar_view.dart';
import 'package:appflowy/plugins/database/widgets/cell/editable_cell_builder.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:provider/provider.dart';

import '../../../../widgets/row/accessory/cell_accessory.dart';
import '../../../../widgets/row/cells/cell_container.dart';
import '../../layout/sizes.dart';
import 'action.dart';

class GridRow extends StatelessWidget {
  const GridRow({
    super.key,
    required this.fieldController,
    required this.viewId,
    required this.rowId,
    required this.rowController,
    required this.cellBuilder,
    required this.openDetailPage,
    required this.index,
    this.shrinkWrap = false,
    required this.editable,
    this.reorderable = true,
  });

  final FieldController fieldController;
  final String viewId;
  final RowId rowId;
  final RowController rowController;
  final EditableCellBuilder cellBuilder;
  final void Function(BuildContext context) openDetailPage;
  final int index;
  final bool shrinkWrap;
  final bool editable;
  final bool reorderable;

  @override
  Widget build(BuildContext context) {
    Widget rowContent = RowContent(
      fieldController: fieldController,
      cellBuilder: cellBuilder,
      onExpand: () => openDetailPage(context),
    );

    if (!shrinkWrap) {
      rowContent = Expanded(child: rowContent);
    }

    rowContent = BlocProvider(
      create: (_) => RowBloc(
        fieldController: fieldController,
        rowId: rowId,
        rowController: rowController,
        viewId: viewId,
      ),
      child: _RowEnterRegion(
        child: Row(
          children: [
            _RowLeading(viewId: viewId, rowId: rowId, index: index, reorderable: reorderable),
            rowContent,
          ],
        ),
      ),
    );

    final selection = GridRowSelectionScope.maybeOf(context);
    if (selection?.selectedRowIds.contains(rowId) == true) {
      rowContent = ColoredBox(color: Theme.of(context).colorScheme.primary.withValues(alpha: .08), child: rowContent);
    }
    if (!editable) {
      rowContent = IgnorePointer(
        child: rowContent,
      );
    }

    return rowContent;
  }
}

class _RowLeading extends StatefulWidget {
  const _RowLeading({
    required this.viewId,
    required this.rowId,
    required this.index,
    required this.reorderable,
  });

  final String viewId;
  final RowId rowId;
  final int index;
  final bool reorderable;

  @override
  State<_RowLeading> createState() => _RowLeadingState();
}

class _RowLeadingState extends State<_RowLeading> {
  final PopoverController popoverController = PopoverController();

  @override
  Widget build(BuildContext context) {
    final hierarchy = InlineSubItemsScope.of(context);
    final selectionController = GridRowSelectionScope.maybeOf(context);
    if (selectionController?.isSelecting == true) {
      return SizedBox(
        width: context
            .read<DatabasePluginWidgetBuilderSize>()
            .horizontalPadding,
        child: Center(
          child: Checkbox.adaptive(
            value: selectionController!.selectedRowIds.contains(widget.rowId),
            semanticLabel: 'grid.row.selectRow'.tr(),
            visualDensity: VisualDensity.compact,
            materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
            onChanged: (_) => _selectRow(context, selectionController),
          ),
        ),
      );
    }

    return AppFlowyPopover(
      controller: popoverController,
      triggerActions: PopoverTriggerFlags.none,
      constraints: BoxConstraints.loose(Size(220, hierarchy?.ready == true ? 320 : 200)),
      direction: PopoverDirection.rightWithCenterAligned,
      margin: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
      popupBuilder: (_) {
        final bloc = context.read<RowBloc>();
        return BlocProvider.value(
          value: context.read<GridBloc>(),
          child: RowActionMenu(
            viewId: bloc.viewId,
            rowId: bloc.rowId,
            additionalActions: hierarchy?.ready == true ? [
              _subItemMenuAction(context, hierarchy!, 'create', Icons.add, 'افزودن زیرمجموعه', 'Add sub-item'),
              _subItemMenuAction(context, hierarchy, 'move', Icons.subdirectory_arrow_right, 'تبدیل به زیرمجموعه', 'Turn into sub-item'),
              if (hierarchy.parentOf(widget.rowId) != null)
                _subItemMenuAction(context, hierarchy, 'detach', Icons.arrow_upward, 'تبدیل به ردیف مستقل', 'Turn into parent item'),
            ] : const [],
          ),
        );
      },
      child: Consumer<RegionStateNotifier>(
        builder: (context, state, _) {
          return SizedBox(
            width: context
                .read<DatabasePluginWidgetBuilderSize>()
                .horizontalPadding,
            child: state.onEnter ? _activeWidget(context, selectionController) : null,
          );
        },
      ),
    );
  }

  Widget _subItemMenuAction(BuildContext context, InlineSubItemsController controller,
      String action, IconData icon, String fa, String en,) {
    final bloc = context.read<GridBloc>();
    return SizedBox(height: GridSize.popoverItemHeight, child: FlowyButton(
      text: FlowyText(subItemText(context,fa,en),overflow:TextOverflow.ellipsis,lineHeight:1),
      leftIcon: Icon(icon,size:16),
      onTap: () {
        popoverController.close();
        performInlineSubItemAction(context,controller,bloc,widget.rowId,action);
      },
    ),);
  }

  void _selectRow(BuildContext context, GridRowSelectionController controller) {
    final rows = context.read<GridBloc>().state.rowInfos.map((r) => r.rowId);
    final ordered = InlineSubItemsScope.of(context)?.project(rows).map((e) => e.id).toList() ?? rows.toList();
    controller.toggle(widget.rowId, orderedRows: ordered,
      extend: HardwareKeyboard.instance.isShiftPressed,);
  }

  Widget _activeWidget(BuildContext context, GridRowSelectionController? selection) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.end,
      children: [
        if (selection != null)
          SizedBox(width: 20, child: Checkbox.adaptive(
            value: selection.selectedRowIds.contains(widget.rowId),
            semanticLabel: 'grid.row.selectRow'.tr(),
            visualDensity: VisualDensity.compact,
            materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
            onChanged: (_) => _selectRow(context, selection),
          ),)
        else InsertRowButton(viewId: widget.viewId),
        if (widget.reorderable)
          ReorderableDragStartListener(index: widget.index, child: RowMenuButton(openMenu: popoverController.show))
        else RowMenuButton(openMenu: popoverController.show),
      ],
    );
  }
}

class InsertRowButton extends StatelessWidget {
  const InsertRowButton({
    super.key,
    required this.viewId,
  });

  final String viewId;

  @override
  Widget build(BuildContext context) {
    return FlowyIconButton(
      tooltipText: LocaleKeys.tooltip_addNewRow.tr(),
      hoverColor: AFThemeExtension.of(context).lightGreyHover,
      width: 20,
      height: 30,
      onPressed: () {
        final rowBloc = context.read<RowBloc>();
        if (context.read<GridBloc>().state.sorts.isNotEmpty) {
          showCancelAndDeleteDialog(
            context: context,
            title: LocaleKeys.grid_sort_sortsActive.tr(
              namedArgs: {
                'intention': LocaleKeys.grid_row_createRowBelowDescription.tr(),
              },
            ),
            description: LocaleKeys.grid_sort_removeSorting.tr(),
            confirmLabel: LocaleKeys.button_remove.tr(),
            closeOnAction: true,
            onDelete: () {
              SortBackendService(viewId: viewId).deleteAllSorts();
              rowBloc.add(const RowEvent.createRow());
            },
          );
        } else {
          rowBloc.add(const RowEvent.createRow());
        }
      },
      iconPadding: const EdgeInsets.all(3),
      icon: FlowySvg(
        FlowySvgs.add_s,
        color: Theme.of(context).colorScheme.tertiary,
      ),
    );
  }
}

class RowMenuButton extends StatefulWidget {
  const RowMenuButton({
    super.key,
    required this.openMenu,
  });

  final VoidCallback openMenu;

  @override
  State<RowMenuButton> createState() => _RowMenuButtonState();
}

class _RowMenuButtonState extends State<RowMenuButton> {
  @override
  Widget build(BuildContext context) {
    return FlowyIconButton(
      richTooltipText: TextSpan(
        children: [
          TextSpan(
            text: '${LocaleKeys.tooltip_dragRow.tr()}\n',
            style: context.tooltipTextStyle(),
          ),
          TextSpan(
            text: LocaleKeys.tooltip_openMenu.tr(),
            style: context.tooltipTextStyle(),
          ),
        ],
      ),
      hoverColor: AFThemeExtension.of(context).lightGreyHover,
      width: 20,
      height: 30,
      onPressed: () => widget.openMenu(),
      iconPadding: const EdgeInsets.all(3),
      icon: FlowySvg(
        FlowySvgs.drag_element_s,
        color: Theme.of(context).colorScheme.tertiary,
      ),
    );
  }
}

class RowContent extends StatelessWidget {
  const RowContent({
    super.key,
    required this.fieldController,
    required this.cellBuilder,
    required this.onExpand,
  });

  final FieldController fieldController;
  final VoidCallback onExpand;
  final EditableCellBuilder cellBuilder;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<int>(
      valueListenable: cellBuilder.databaseController.computedFieldsRevision,
      builder: (context, _, __) => BlocBuilder<RowBloc, RowState>(
        builder: (context, state) {
          return IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ..._makeCells(context, state.cellContexts),
                _finalCellDecoration(context),
              ],
            ),
          );
        },
      ),
    );
  }

  List<Widget> _makeCells(
    BuildContext context,
    List<CellContext> cellContexts,
  ) {
    return cellContexts.map(
      (cellContext) {
        final fieldInfo = fieldController.getField(cellContext.fieldId)!;
        final EditableCellWidget child = cellBuilder.buildStyled(
          cellContext,
          EditableCellStyle.desktopGrid,
        );
        return CellContainer(
          width: fieldInfo.width!.toDouble(),
          isPrimary: fieldInfo.field.isPrimary,
          leading: fieldInfo.field.isPrimary ? InlineSubItemLeading(rowId: cellContext.rowId) : null,
          accessoryBuilder: (buildContext) {
            final builder = child.accessoryBuilder;
            final List<GridCellAccessoryBuilder> accessories = [];
            if (fieldInfo.field.isPrimary) {
              accessories.add(GridCellAccessoryBuilder(builder: (key) =>
                InlineAddSubItem(key: key, rowId: cellContext.rowId),),);
              accessories.add(
                GridCellAccessoryBuilder(
                  builder: (key) => PrimaryCellAccessory(
                    key: key,
                    onTap: onExpand,
                    isCellEditing: buildContext.isCellEditing,
                  ),
                ),
              );
            }

            if (builder != null) {
              accessories.addAll(builder(buildContext));
            }

            return accessories;
          },
          child: child,
        );
      },
    ).toList();
  }

  Widget _finalCellDecoration(BuildContext context) {
    return MouseRegion(
      cursor: SystemMouseCursors.basic,
      child: ValueListenableBuilder(
        valueListenable: cellBuilder.databaseController.compactModeNotifier,
        builder: (context, compactMode, _) {
          return Container(
            width: GridSize.newPropertyButtonWidth,
            constraints: BoxConstraints(minHeight: compactMode ? 32 : 36),
            decoration: BoxDecoration(
              border: Border(
                bottom:
                    BorderSide(color: AFThemeExtension.of(context).borderColor),
              ),
            ),
          );
        },
      ),
    );
  }
}

class RegionStateNotifier extends ChangeNotifier {
  bool _onEnter = false;

  set onEnter(bool value) {
    if (_onEnter != value) {
      _onEnter = value;
      notifyListeners();
    }
  }

  bool get onEnter => _onEnter;
}

class _RowEnterRegion extends StatefulWidget {
  const _RowEnterRegion({required this.child});

  final Widget child;

  @override
  State<_RowEnterRegion> createState() => _RowEnterRegionState();
}

class _RowEnterRegionState extends State<_RowEnterRegion> {
  late final RegionStateNotifier _rowStateNotifier;

  @override
  void initState() {
    super.initState();
    _rowStateNotifier = RegionStateNotifier();
  }

  @override
  Future<void> dispose() async {
    _rowStateNotifier.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider.value(
      value: _rowStateNotifier,
      child: MouseRegion(
        cursor: SystemMouseCursors.click,
        onEnter: (p) => _rowStateNotifier.onEnter = true,
        onExit: (p) => _rowStateNotifier.onEnter = false,
        child: widget.child,
      ),
    );
  }
}
