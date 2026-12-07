import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/mobile/presentation/database/board/board.dart';
import 'package:appflowy/mobile/presentation/database/board/widgets/group_card_header.dart';
import 'package:appflowy/mobile/presentation/database/card/card.dart';
import 'package:appflowy/plugins/database/domain/bulk_cell_service.dart';
import 'package:appflowy/plugins/database/widgets/subgroup/subgroup_view.dart';
import 'package:appflowy/plugins/database/widgets/subgroup/subgroup_board.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_bulk_editor.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/board/application/board_bloc.dart';
import 'package:appflowy/plugins/database/widgets/card/card.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_builder.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_style_maps/mobile_board_card_cell_style.dart';
import 'package:appflowy/shared/flowy_error_page.dart';
import 'package:appflowy/util/field_type_extension.dart';
import 'package:appflowy/workspace/application/settings/appearance/appearance_cubit.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/protobuf.dart';
import 'package:appflowy_board/appflowy_board.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';

class MobileBoardPage extends StatefulWidget {
  const MobileBoardPage({
    super.key,
    required this.view,
    required this.databaseController,
    this.onEditStateChanged,
  });

  final ViewPB view;

  final DatabaseController databaseController;

  /// Called when edit state changed
  final VoidCallback? onEditStateChanged;

  @override
  State<MobileBoardPage> createState() => _MobileBoardPageState();
}

class _MobileBoardPageState extends State<MobileBoardPage> {
  late final ValueNotifier<DidCreateRowResult?> _didCreateRow;

  @override
  void initState() {
    super.initState();
    _didCreateRow = ValueNotifier(null)..addListener(_handleDidCreateRow);
  }

  @override
  void dispose() {
    _didCreateRow
      ..removeListener(_handleDidCreateRow)
      ..dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return BlocProvider<BoardBloc>(
      create: (_) => BoardBloc(
        databaseController: widget.databaseController,
        didCreateRow: _didCreateRow,
      )..add(const BoardEvent.initial()),
      child: BlocBuilder<BoardBloc, BoardState>(
        builder: (context, state) => state.maybeMap(
          loading: (_) => const Center(
            child: CircularProgressIndicator.adaptive(),
          ),
          error: (err) => Center(
            child: AppFlowyErrorPage(
              error: err.error,
            ),
          ),
          ready: (data) => const _BoardContent(),
          orElse: () => const SizedBox.shrink(),
        ),
      ),
    );
  }

  void _handleDidCreateRow() {
    if (_didCreateRow.value != null) {
      final result = _didCreateRow.value!;
      switch (result.action) {
        case DidCreateRowAction.openAsPage:
          context.push(
            MobileRowDetailPage.routeName,
            extra: {
              MobileRowDetailPage.argRowId: result.rowMeta.id,
              MobileRowDetailPage.argDatabaseController:
                  widget.databaseController,
            },
          );
          break;
        default:
          break;
      }
    }
  }
}

class _BoardContent extends StatefulWidget {
  const _BoardContent();

  @override
  State<_BoardContent> createState() => _BoardContentState();
}

class _BoardContentState extends State<_BoardContent> {
  late final ScrollController scrollController;
  final Set<GroupedRowId> _selectedCards = {};
  bool _selectionMode = false;
  bool _bulkEditing = false;

  Future<void> _bulkEdit(BuildContext context) async {
    if (_bulkEditing || !_selectionMode) return;
    final bloc = context.read<BoardBloc>();
    final viewId = bloc.viewId;
    final selected = _selectedCards.map((card) => card.rowId).toSet();
    bool stillValid() => mounted && context.mounted && !bloc.isClosed &&
        _selectionMode && bloc.viewId == viewId &&
        BulkCellValues.sameSelection(selected, _selectedCards.map((card) => card.rowId).toSet());
    setState(() => _bulkEditing = true);
    try {
      await showDatabaseBulkEdit(context: context, viewId: viewId,
        selected: selected, stillValid: stillValid,);
    } finally {
      if (mounted) setState(() => _bulkEditing = false);
    }
  }

  void _toggleSelection(GroupedRowId groupedRowId) {
    if (_bulkEditing) return;
    setState(() {
      if (!_selectedCards.add(groupedRowId)) {
        _selectedCards.remove(groupedRowId);
      }
    });
  }

  void _clearSelection() {
    if (!mounted || _bulkEditing || _selectedCards.isEmpty) return;
    setState(() => _selectedCards.clear());
  }

  void _setSelectionMode(bool enabled) {
    if (!mounted || _bulkEditing) return;
    setState(() {
      _selectionMode = enabled;
      if (!enabled) _selectedCards.clear();
    });
  }

  void _deleteSelectedCards(BuildContext context) {
    final selectedCards = List<GroupedRowId>.of(_selectedCards);
    if (_bulkEditing || selectedCards.isEmpty) return;
    NavigatorOkCancelDialog(
      message: selectedCards.length == 1
          ? LocaleKeys.grid_row_deleteCardPrompt.tr()
          : 'grid.row.deleteSelectedCardsPrompt'.tr(),
      onOkPressed: () {
        if (!mounted || !context.mounted || _bulkEditing) return;
        context.read<BoardBloc>().add(BoardEvent.deleteCards(selectedCards));
        _clearSelection();
      },
    ).show(context);
  }

  Widget _buildSelectionBar(BuildContext context, {required bool canDelete}) {
    final count = _selectedCards.map((card) => card.rowId).toSet().length;
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(12, 4, 12, 8),
      child: Wrap(
        spacing: 4,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Text('grid.row.selectedRowsCount'.tr(args: [count.toString()]),
            style: Theme.of(context).textTheme.labelLarge,),
          IconButton(
            tooltip: 'board.clearSelection'.tr(),
            onPressed: _bulkEditing || count == 0 ? null : _clearSelection,
            icon: const Icon(Icons.close),
          ),
          TextButton.icon(
            onPressed: !canDelete || _bulkEditing || count == 0 ||
                count > BulkCellValues.maxRows ? null : () => _bulkEdit(context),
            icon: _bulkEditing ? const SizedBox.square(dimension: 16,
              child: CircularProgressIndicator(strokeWidth: 2),) : const Icon(Icons.edit_outlined),
            label: Text(bulkText(context, 'ویرایش گروهی', 'Bulk edit')),
          ),
          IconButton(
            tooltip: LocaleKeys.grid_row_delete.tr(),
            onPressed: canDelete && !_bulkEditing && count > 0
                ? () => _deleteSelectedCards(context) : null,
            icon: const Icon(Icons.delete_outline),
          ),
          IconButton(
            tooltip: 'board.doneSelecting'.tr(),
            onPressed: _bulkEditing ? null : () => _setSelectionMode(false),
            icon: const Icon(Icons.check),
          ),
          if (count > BulkCellValues.maxRows)
            Text(bulkText(context, 'سقف ویرایش گروهی: ۱۰۰۰ ردیف', 'Bulk edit limit: 1,000 rows')),
        ],
      ),
    );
  }

  Widget _buildSelectCardsButton({required bool enabled}) {
    if (!enabled) return const SizedBox.shrink();
    return Align(
      alignment: AlignmentDirectional.centerEnd,
      child: Padding(
        padding: const EdgeInsetsDirectional.fromSTEB(12, 4, 12, 4),
        child: TextButton.icon(
          onPressed: () => _setSelectionMode(true),
          icon: const Icon(Icons.checklist),
          label: Text('board.selectCards'.tr()),
        ),
      ),
    );
  }

  @override
  void initState() {
    super.initState();
    scrollController = ScrollController();
  }

  @override
  void dispose() {
    scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final screenWidth = MediaQuery.of(context).size.width;
    final config = AppFlowyBoardConfig(
      groupCornerRadius: 8,
      groupBackgroundColor: Theme.of(context).colorScheme.secondary,
      groupMargin: const EdgeInsets.fromLTRB(4, 0, 4, 12),
      groupHeaderPadding: const EdgeInsets.all(8),
      groupBodyPadding: const EdgeInsets.all(4),
      groupFooterPadding: const EdgeInsets.all(8),
      cardMargin: const EdgeInsets.all(4),
    );

    return BlocBuilder<BoardBloc, BoardState>(
      builder: (context, state) {
        return state.maybeMap(
          orElse: () => const SizedBox.shrink(),
          ready: (state) {
            final isEditable =
                context.watch<PageAccessLevelBloc?>()?.state.isEditable ??
                    false;
            final showCreateGroupButton = context
                    .read<BoardBloc>()
                    .groupingFieldType
                    ?.canCreateNewGroup ??
                false;
            final showHiddenGroups = state.hiddenGroups.isNotEmpty;
            return Column(
              children: [
                if (_selectionMode)
                  _buildSelectionBar(context, canDelete: isEditable),
                if (!_selectionMode)
                  _buildSelectCardsButton(enabled: isEditable),
                Expanded(
                  child: SubgroupView(
                    key: ValueKey('mobile_board_subgroup_${context.read<BoardBloc>().viewId}'),
                    controller: context.read<BoardBloc>().databaseController,
                    builder: (context, field, hideEmpty) {
                      if (field != null) {
                        return SubgroupBoard(
                          key: ValueKey('mobile_board_secondary_${context.read<BoardBloc>().viewId}'),
                          bloc: context.read<BoardBloc>(),
                          field: field, hideEmpty: hideEmpty,
                          cardBuilder: (context, column, item) => _buildCard(
                            context: context, afGroupData: column, afGroupItem: item,
                            cardMargin: config.cardMargin, isEditable: isEditable,
                          ),
                        );
                      }
                      return AppFlowyBoard(
                    scrollController: scrollController,
                    controller: context.read<BoardBloc>().boardController,
                    groupConstraints:
                        BoxConstraints.tightFor(width: screenWidth * 0.7),
                    config: config,
                    leading: showHiddenGroups
                        ? MobileHiddenGroupsColumn(
                            padding: config.groupHeaderPadding,
                          )
                        : const HSpace(16),
                    trailing: showCreateGroupButton && isEditable
                        ? const MobileBoardTrailing()
                        : const HSpace(16),
                    headerBuilder: (_, groupData) {
                      return IgnorePointer(
                        ignoring: !isEditable,
                        child: GroupCardHeader(
                          groupData: groupData,
                        ),
                      );
                    },
                    footerBuilder: _buildFooter,
                    cardBuilder: (_, column, columnItem) => _buildCard(
                      context: context,
                      afGroupData: column,
                      afGroupItem: columnItem,
                      cardMargin: config.cardMargin,
                      isEditable: isEditable,
                    ),
                  );
                    },
                  ),
                ),
              ],
            );
          },
        );
      },
    );
  }

  Widget _buildFooter(BuildContext context, AppFlowyGroupData columnData) {
    final isEditable =
        context.read<PageAccessLevelBloc?>()?.state.isEditable ?? false;
    final style = Theme.of(context);

    return SizedBox(
      height: 42,
      width: double.infinity,
      child: IgnorePointer(
        ignoring: !isEditable,
        child: TextButton.icon(
          style: TextButton.styleFrom(
            padding: const EdgeInsets.only(left: 8),
            alignment: Alignment.centerLeft,
          ),
          icon: FlowySvg(
            FlowySvgs.add_m,
            color: style.colorScheme.onSurface,
          ),
          label: Text(
            LocaleKeys.board_column_createNewCard.tr(),
            style: style.textTheme.bodyMedium?.copyWith(
              color: style.colorScheme.onSurface,
            ),
          ),
          onPressed: () => context.read<BoardBloc>().add(
                BoardEvent.createRow(
                  columnData.id,
                  OrderObjectPositionTypePB.End,
                  null,
                  null,
                ),
              ),
        ),
      ),
    );
  }

  Widget _buildCard({
    required BuildContext context,
    required AppFlowyGroupData afGroupData,
    required AppFlowyGroupItem afGroupItem,
    required EdgeInsets cardMargin,
    required bool isEditable,
  }) {
    final boardBloc = context.read<BoardBloc>();
    final groupItem = afGroupItem as GroupItem;
    final groupData = afGroupData.customData as GroupData;
    final rowMeta = groupItem.row;
    final groupedRowId = GroupedRowId(
      rowId: rowMeta.id,
      groupId: groupData.group.groupId,
    );
    final isSelected = _selectedCards.contains(groupedRowId);

    final cellBuilder =
        CardCellBuilder(databaseController: boardBloc.databaseController);

    final groupItemId = groupItem.row.id + groupData.group.groupId;
    final isLocked =
        context.read<PageAccessLevelBloc?>()?.state.isLocked ?? false;

    return Container(
      key: ValueKey(groupItemId),
      margin: cardMargin,
      decoration: _makeBoxDecoration(context, selected: isSelected),
      child: Stack(
        children: [
          BlocProvider.value(
            value: boardBloc,
            child: IgnorePointer(
              ignoring: isLocked,
              child: RowCard(
                fieldController: boardBloc.fieldController,
                rowMeta: rowMeta,
                viewId: boardBloc.viewId,
                rowCache: boardBloc.rowCache,
                groupingFieldId: groupItem.fieldInfo.id,
                isEditing: false,
                cellBuilder: cellBuilder,
                onTap: (context) {
                  if (_selectionMode) {
                    if (isEditable) _toggleSelection(groupedRowId);
                    return;
                  }
                  context.push(
                    MobileRowDetailPage.routeName,
                    extra: {
                      MobileRowDetailPage.argRowId: rowMeta.id,
                      MobileRowDetailPage.argDatabaseController:
                          context.read<BoardBloc>().databaseController,
                    },
                  );
                },
                onStartEditing: () {},
                onEndEditing: () {},
                styleConfiguration: RowCardStyleConfiguration(
                  cellStyleMap: mobileBoardCardCellStyleMap(context),
                  showAccessory: false,
                ),
                userProfile: boardBloc.userProfile,
              ),
            ),
          ),
          if (isSelected)
            PositionedDirectional(
              top: 8,
              end: 8,
              child: IgnorePointer(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: Theme.of(context).colorScheme.surface,
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    Icons.check_circle,
                    color: Theme.of(context).colorScheme.primary,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  BoxDecoration _makeBoxDecoration(
    BuildContext context, {
    required bool selected,
  }) {
    final themeMode = context.read<AppearanceSettingsCubit>().state.themeMode;
    return BoxDecoration(
      color: AFThemeExtension.of(context).background,
      borderRadius: const BorderRadius.all(Radius.circular(8)),
      border: themeMode == ThemeMode.light || selected
          ? Border.fromBorderSide(
              BorderSide(
                color: selected
                    ? Theme.of(context).colorScheme.primary
                    : Theme.of(context)
                        .colorScheme
                        .outline
                        .withValues(alpha: 0.5),
              ),
            )
          : null,
      boxShadow: themeMode == ThemeMode.light
          ? [
              BoxShadow(
                color: Theme.of(context)
                    .colorScheme
                    .outline
                    .withValues(alpha: 0.5),
                blurRadius: 4,
                offset: const Offset(0, 2),
              ),
            ]
          : null,
    );
  }
}
