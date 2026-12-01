import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/database/application/field/field_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_row_selection.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_inline_sub_items.dart';
import 'package:appflowy/plugins/database/grid/application/grid_header_bloc.dart';
import 'package:appflowy/plugins/database/tab_bar/tab_bar_view.dart';
import 'package:appflowy/plugins/database/widgets/formula/formula_field_actions.dart';
import 'package:appflowy/plugins/database/widgets/formula/rollup_field_actions.dart';
import 'package:appflowy/plugins/database/widgets/field/field_type_list.dart';
import 'package:appflowy/util/field_type_extension.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/field_entities.pb.dart';
import 'package:appflowy_backend/log.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:reorderables/reorderables.dart';
import 'package:universal_platform/universal_platform.dart';

import '../../layout/sizes.dart';
import 'desktop_field_cell.dart';

class GridHeaderSliverAdaptor extends StatefulWidget {
  const GridHeaderSliverAdaptor({
    super.key,
    required this.viewId,
    required this.shrinkWrap,
    required this.anchorScrollController,
  });

  final String viewId;
  final ScrollController anchorScrollController;
  final bool shrinkWrap;

  @override
  State<GridHeaderSliverAdaptor> createState() =>
      _GridHeaderSliverAdaptorState();
}

class _GridHeaderSliverAdaptorState extends State<GridHeaderSliverAdaptor> {
  @override
  Widget build(BuildContext context) {
    final fieldController =
        context.read<GridBloc>().databaseController.fieldController;
    final databaseSize = context.watch<DatabasePluginWidgetBuilderSize?>();
    final horizontalPadding = databaseSize?.horizontalPadding ?? 0.0;
    final paddingLeft = databaseSize?.paddingLeftWithMaxDocumentWidth ?? 0.0;
    return BlocProvider(
      create: (context) {
        return GridHeaderBloc(
          viewId: widget.viewId,
          fieldController: fieldController,
        )..add(const GridHeaderEvent.initial());
      },
      child: LayoutBuilder(builder: (context, constraints) => SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        controller: widget.anchorScrollController,
        child: Padding(
          padding: widget.shrinkWrap
              ? EdgeInsetsDirectional.fromSTEB(
                  horizontalPadding + paddingLeft,
                  0,
                  horizontalPadding,
                  0,
                )
              : EdgeInsets.zero,
          child: ConstrainedBox(
            constraints: BoxConstraints(minWidth: databaseSize?.fullWidth == true && constraints.maxWidth.isFinite
                ? (constraints.maxWidth - (widget.shrinkWrap ? horizontalPadding * 2 + paddingLeft : 0)).clamp(0.0, double.infinity).toDouble()
                : 0),
            child: Align(
              alignment: AlignmentDirectional.centerStart,
              child: _GridHeader(viewId: widget.viewId, fieldController: fieldController),
            ),
          ),
        ),
      )),
    );
  }
}

class _GridHeader extends StatefulWidget {
  const _GridHeader({required this.viewId, required this.fieldController});

  final String viewId;
  final FieldController fieldController;

  @override
  State<_GridHeader> createState() => _GridHeaderState();
}

class _GridHeaderState extends State<_GridHeader> {
  final Map<String, ValueKey<String>> _gridMap = {};
  final _scrollController = ScrollController();
  bool _hoveringLeading = false;

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<GridHeaderBloc, GridHeaderState>(
      builder: (context, state) {
        final cells = state.fields
            .map(
              (fieldInfo) => GridFieldCell(
                key: _getKeyById(fieldInfo.id),
                viewId: widget.viewId,
                fieldInfo: fieldInfo,
                fieldController: widget.fieldController,
                onTap: () => context
                    .read<GridHeaderBloc>()
                    .add(GridHeaderEvent.startEditingField(fieldInfo.id)),
                onFieldInsertedOnEitherSide: (fieldId) => context
                    .read<GridHeaderBloc>()
                    .add(GridHeaderEvent.startEditingNewField(fieldId)),
                onEditorOpened: () => context
                    .read<GridHeaderBloc>()
                    .add(const GridHeaderEvent.endEditingField()),
                isEditing: state.editingFieldId == fieldInfo.id,
                isNew: state.newFieldId == fieldInfo.id,
              ),
            )
            .toList();

        return RepaintBoundary(
          child: ReorderableRow(
            scrollController: _scrollController,
            buildDraggableFeedback: (context, constraints, child) => Material(
              color: Colors.transparent,
              child: child,
            ),
            draggingWidgetOpacity: 0,
            header: _cellLeading(),
            needsLongPressDraggable: UniversalPlatform.isMobile,
            footer: _CellTrailing(viewId: widget.viewId),
            onReorder: (int oldIndex, int newIndex) {
              context
                  .read<GridHeaderBloc>()
                  .add(GridHeaderEvent.moveField(oldIndex, newIndex));
            },
            children: cells,
          ),
        );
      },
    );
  }

  /// This is a workaround for [ReorderableRow].
  /// [ReorderableRow] warps the child's key with a [GlobalKey].
  /// It will trigger the child's widget's to recreate.
  /// The state will lose.
  ValueKey<String>? _getKeyById(String id) {
    if (_gridMap.containsKey(id)) {
      return _gridMap[id];
    }
    final newKey = ValueKey(id);
    _gridMap[id] = newKey;
    return newKey;
  }

  Widget _cellLeading() {
    final selection = GridRowSelectionScope.maybeOf(context);
    final rows = context.watch<GridBloc>().state.rowInfos.map((r) => r.rowId);
    final ids = (InlineSubItemsScope.of(context)?.project(rows).map((e) => e.id) ?? rows).toSet();
    final selected = selection?.selectedRowIds ?? const <String>{};
    final count = selected.intersection(ids).length;
    final editable = context.watch<PageAccessLevelBloc?>()?.state.isEditable ?? false;
    return MouseRegion(
      onEnter: (_) => setState(() => _hoveringLeading = true),
      onExit: (_) => setState(() => _hoveringLeading = false),
      child: SizedBox(
        width: context.read<DatabasePluginWidgetBuilderSize>().horizontalPadding,
        height: GridSize.headerHeight,
        child: selection != null && editable && ids.isNotEmpty &&
            (_hoveringLeading || selection.isSelecting)
          ? Center(child: Checkbox.adaptive(
              value: count == 0 ? false : count == ids.length ? true : null,
              tristate: true,
              semanticLabel: context.locale.languageCode == 'fa' ? 'انتخاب همه ردیف‌ها' : 'Select all rows',
              visualDensity: VisualDensity.compact,
              materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
              onChanged: (_) => selection.toggleAll(ids),
            ))
          : null,
      ),
    );
  }
}

class _CellTrailing extends StatelessWidget {
  const _CellTrailing({required this.viewId});

  final String viewId;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: GridSize.newPropertyButtonWidth,
      height: GridSize.headerHeight,
      decoration: BoxDecoration(
        border: Border(
          bottom: BorderSide(color: AFThemeExtension.of(context).borderColor),
        ),
      ),
      child: CreateFieldButton(
        viewId: viewId,
        onFieldCreated: (fieldId) => context
            .read<GridHeaderBloc>()
            .add(GridHeaderEvent.startEditingNewField(fieldId)),
      ),
    );
  }
}

enum _ComputedProperty { formula, rollup }

class CreateFieldButton extends StatefulWidget {
  const CreateFieldButton({
    super.key,
    required this.viewId,
    required this.onFieldCreated,
    this.databaseController,
  });

  final String viewId;
  final DatabaseController? databaseController;
  final void Function(String fieldId) onFieldCreated;

  @override
  State<CreateFieldButton> createState() => _CreateFieldButtonState();
}

class _CreateFieldButtonState extends State<CreateFieldButton> {
  bool _creating = false;

  Future<void> _create(Object type) async {
    if (_creating) return;
    setState(() => _creating = true);
    try {
      if (!await canWriteView(widget.viewId) || !mounted) return;
      if (type == _ComputedProperty.formula) {
        await createFormulaField(context: context, viewId: widget.viewId, controller: widget.databaseController);
      } else if (type == _ComputedProperty.rollup) {
        await createRollupField(context: context, viewId: widget.viewId, controller: widget.databaseController);
      } else if (type is FieldType) {
        final result = await FieldBackendService.createField(
          viewId: widget.viewId,
          fieldType: type,
        );
        if (!mounted) return;
        result.fold(
          (field) => widget.onFieldCreated(field.id),
          (err) {
            Log.error('Failed to create field: $err');
            ScaffoldMessenger.maybeOf(context)?.showSnackBar(
              SnackBar(content: Text('notionParity.saveFailed'.tr())),
            );
          },
        );
      }
    } finally {
      if (mounted) setState(() => _creating = false);
    }
  }

  PopupMenuItem<Object> _item(Object value, Widget icon, String label) =>
      PopupMenuItem<Object>(
        value: value,
        height: 32,
        child: Row(children: [
          SizedBox(width: 20, child: Center(child: icon)),
          const SizedBox(width: 8),
          Expanded(child: Text(label, overflow: TextOverflow.ellipsis)),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final access = context.watch<PageAccessLevelBloc?>()?.state;
    return PopupMenuButton<Object>(
      enabled: !_creating && (access == null ||
          (!access.isLoadingLockStatus && access.isEditable)),
      tooltip: LocaleKeys.grid_field_newProperty.tr(),
      position: PopupMenuPosition.under,
      onSelected: _create,
      itemBuilder: (_) => [
        for (final type in supportedFieldTypes) ...[
          _item(type, FlowySvg(type.svgData, size: const Size.square(16)), type.i18n),
          if (type == FieldType.Relation) ...[
            _item(_ComputedProperty.formula, const Text('ƒx'), 'notionParity.formula'.tr()),
            _item(_ComputedProperty.rollup, const Text('Σ'), 'notionParity.rollup'.tr()),
          ],
        ],
      ],
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8),
        child: Row(children: [
          const FlowySvg(FlowySvgs.add_less_padding_s, size: Size.square(16)),
          const SizedBox(width: 6),
          Expanded(child: Text(LocaleKeys.grid_field_newProperty.tr(),
            overflow: TextOverflow.ellipsis)),
        ]),
      ),
    );
  }
}
