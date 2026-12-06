import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/plugins/database/application/field/field_cell_bloc.dart';
import 'package:appflowy/plugins/database/application/field/field_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/widgets/field/field_editor.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_field_editor_action.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:appflowy/plugins/database/widgets/cell_editor/extension.dart';
import 'package:appflowy/shared/icon_emoji_picker/icon_picker.dart';
import 'package:appflowy/util/field_type_extension.dart';
import 'package:appflowy/util/theme_extension.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/field_entities.pb.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flowy_infra_ui/style_widget/hover.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../layout/sizes.dart';
import 'grid_column_resize_handle.dart';

class GridFieldCell extends StatefulWidget {
  const GridFieldCell({
    super.key,
    required this.viewId,
    required this.fieldController,
    required this.fieldInfo,
    required this.onTap,
    required this.onEditorOpened,
    required this.onFieldInsertedOnEitherSide,
    required this.isEditing,
    required this.isNew,
  });

  final String viewId;
  final FieldController fieldController;
  final FieldInfo fieldInfo;
  final VoidCallback onTap;
  final VoidCallback onEditorOpened;
  final void Function(String fieldId) onFieldInsertedOnEitherSide;
  final bool isEditing;
  final bool isNew;

  @override
  State<GridFieldCell> createState() => _GridFieldCellState();
}

class _GridFieldCellState extends State<GridFieldCell> {
  final PopoverController popoverController = PopoverController();
  late final FieldCellBloc _bloc;
  late final DatabaseController _databaseController;
  int _resizeRevision = 0;

  (String, String, num?) get _resizeScope =>
      (widget.viewId, widget.fieldInfo.id, widget.fieldInfo.width);

  @override
  void initState() {
    super.initState();
    _databaseController = context.read<GridBloc>().databaseController;
    _databaseController.computedFieldsRevision
        .addListener(_onFormulaFieldsChanged);
    _bloc = FieldCellBloc(viewId: widget.viewId, fieldInfo: widget.fieldInfo);
    if (widget.isEditing) {
      WidgetsBinding.instance.addPostFrameCallback((timeStamp) {
        if (mounted) popoverController.show();
      });
    }
  }

  void _onFormulaFieldsChanged() {
    if (mounted) setState(() {});
  }

  @override
  void didUpdateWidget(covariant oldWidget) {
    if (widget.fieldInfo != oldWidget.fieldInfo && !_bloc.isClosed) {
      _resizeRevision++;
      _bloc.add(FieldCellEvent.onFieldChanged(widget.fieldInfo));
    }
    if (widget.isEditing) {
      WidgetsBinding.instance.addPostFrameCallback((timeStamp) {
        if (mounted) popoverController.show();
      });
    }
    super.didUpdateWidget(oldWidget);
  }

  bool get _mayResize {
    final access = context.read<PageAccessLevelBloc?>()?.state;
    return access != null && access.isEditable && !access.isLoadingLockStatus;
  }

  void _cancelResize() {
    _resizeRevision++;
    if (!_bloc.isClosed) {
      _bloc.add(FieldCellEvent.onFieldChanged(widget.fieldInfo));
    }
  }

  Future<void> _commitResize() async {
    final revision = _resizeRevision;
    final scope = _resizeScope;
    final allowed = _mayResize && await canWriteView(scope.$1);
    if (!mounted || revision != _resizeRevision || scope != _resizeScope) return;
    final lifecycle = WidgetsBinding.instance.lifecycleState;
    if (!allowed || !_mayResize ||
        (lifecycle != null && lifecycle != AppLifecycleState.resumed)) {
      _cancelResize();
      return;
    }
    _bloc.add(const FieldCellEvent.endUpdateWidth());
  }

  @override
  Widget build(BuildContext context) {
    final access = context.watch<PageAccessLevelBloc?>()?.state;
    final canResize = access != null && access.isEditable && !access.isLoadingLockStatus;
    final rtl = Directionality.of(context) == TextDirection.rtl;
    return BlocProvider.value(
      value: _bloc,
      child: BlocBuilder<FieldCellBloc, FieldCellState>(
        builder: (context, state) {
          final button = AppFlowyPopover(
            triggerActions: PopoverTriggerFlags.none,
            constraints: const BoxConstraints(),
            margin: EdgeInsets.zero,
            direction: Directionality.of(context) == TextDirection.rtl
                ? PopoverDirection.bottomWithRightAligned
                : PopoverDirection.bottomWithLeftAligned,
            controller: popoverController,
            popupBuilder: (BuildContext context) {
              widget.onEditorOpened();
              final formula = _databaseController.isFormulaField(widget.fieldInfo.id);
              final rollup = _databaseController.isRollupField(widget.fieldInfo.id);
              if (!formula && !rollup &&
                  _databaseController.shouldProtectRichTextField(
                    widget.fieldInfo.id,
                  )) {
                return const SizedBox.shrink();
              }
              return FieldEditor(
                viewId: widget.viewId,
                fieldController: widget.fieldController,
                fieldInfo: widget.fieldInfo,
                isNewField: widget.isNew,
                initialPage: widget.isNew
                    ? FieldEditorPage.details
                    : FieldEditorPage.general,
                onFieldInserted: widget.onFieldInsertedOnEitherSide,
                computedLabel: formula ? 'notionParity.formula'.tr()
                    : rollup ? 'notionParity.rollup'.tr() : null,
                onEditComputed: formula || rollup ? () {
                  final fieldId = widget.fieldInfo.id;
                  PopoverContainer.of(context).closeAll();
                  editComputedField(
                    context: this.context,
                    controller: _databaseController,
                    fieldId: fieldId,
                  );
                } : null,
              );
            },
            child: FlowyTooltip(
              message: localizedDatabaseLabel(widget.fieldInfo.name),
              preferBelow: false,
              child: SizedBox(
                height: GridSize.headerHeight,
                child: FieldCellButton(
                  field: widget.fieldInfo.field,
                  onTap: widget.onTap,
                  isFormula:
                      _databaseController.isFormulaField(widget.fieldInfo.id),
                  isRollup:
                      _databaseController.isRollupField(widget.fieldInfo.id),
                  margin: const EdgeInsetsDirectional.fromSTEB(8, 6, 8, 6),
                ),
              ),
            ),
          );

          final line = PositionedDirectional(
            top: 0,
            bottom: 0,
            end: 0,
            child: GridColumnResizeHandle(
              enabled: canResize,
              scope: _resizeScope,
              onStart: () {
                _resizeRevision++;
                _bloc.add(FieldCellEvent.onFieldChanged(widget.fieldInfo));
                _bloc.add(const FieldCellEvent.onResizeStart());
              },
              onOffset: (offset) =>
                  _bloc.add(FieldCellEvent.startUpdateWidth(offset)),
              onCommit: _commitResize,
              onCancel: _cancelResize,
              child: canResize ? FlowyHover(
                cursor: SystemMouseCursors.resizeLeftRight,
                style: HoverStyle(
                  hoverColor: Theme.of(context).colorScheme.primary,
                  borderRadius: BorderRadius.zero,
                  contentMargin: rtl
                      ? const EdgeInsets.only(right: 6)
                      : const EdgeInsets.only(left: 6),
                ),
                child: const SizedBox(width: 4),
              ) : const SizedBox.shrink(),
            ),
          );

          return _GridHeaderCellContainer(
            width: state.width,
            child: Stack(
              alignment: AlignmentDirectional.centerStart,
              children: [button, line],
            ),
          );
        },
      ),
    );
  }

  @override
  void dispose() {
    _databaseController.computedFieldsRevision
        .removeListener(_onFormulaFieldsChanged);
    _bloc.close();
    super.dispose();
  }
}

class _GridHeaderCellContainer extends StatelessWidget {
  const _GridHeaderCellContainer({
    required this.child,
    required this.width,
  });

  final Widget child;
  final double width;

  @override
  Widget build(BuildContext context) {
    final borderSide =
        BorderSide(color: AFThemeExtension.of(context).borderColor);
    final decoration = BoxDecoration(
      border: BorderDirectional(
        end: borderSide,
        bottom: borderSide,
      ),
    );

    return Container(
      width: width,
      decoration: decoration,
      child: child,
    );
  }
}

class FieldCellButton extends StatelessWidget {
  const FieldCellButton({
    super.key,
    required this.field,
    required this.onTap,
    this.maxLines = 1,
    this.radius = BorderRadius.zero,
    this.margin,
    this.isFormula = false,
    this.isRollup = false,
  });

  final FieldPB field;
  final VoidCallback onTap;
  final int? maxLines;
  final BorderRadius? radius;
  final EdgeInsetsGeometry? margin;
  final bool isFormula;
  final bool isRollup;

  @override
  Widget build(BuildContext context) {
    return FlowyButton(
      hoverColor: AFThemeExtension.of(context).lightGreyHover,
      onTap: onTap,
      leftIcon: isFormula
          ? const Text('ƒx', style: TextStyle(fontWeight: FontWeight.w600))
          : isRollup
              ? const Text('Σ', style: TextStyle(fontWeight: FontWeight.w600))
              : FieldIcon(fieldInfo: FieldInfo.initial(field)),
      rightIcon: field.fieldType.rightIcon != null
          ? FlowySvg(
              field.fieldType.rightIcon!,
              blendMode: null,
              size: const Size.square(18),
            )
          : null,
      radius: radius,
      text: FlowyText(
        localizedDatabaseLabel(field.name),
        lineHeight: 1.0,
        maxLines: maxLines,
        overflow: TextOverflow.ellipsis,
        color: AFThemeExtension.of(context).textColor,
      ),
      margin: margin ?? GridSize.cellContentInsets,
    );
  }
}

class FieldIcon extends StatelessWidget {
  const FieldIcon({
    super.key,
    required this.fieldInfo,
    this.dimension = 16.0,
  });

  final FieldInfo fieldInfo;
  final double dimension;

  @override
  Widget build(BuildContext context) {
    final svgContent = kIconGroups?.findSvgContent(
      fieldInfo.icon,
    );
    final color =
        Theme.of(context).isLightMode ? const Color(0xFF171717) : Colors.white;
    return svgContent == null
        ? FlowySvg(
            fieldInfo.fieldType.svgData,
            color: color.withValues(alpha: 0.6),
            size: Size.square(dimension),
          )
        : SizedBox.square(
            dimension: dimension,
            child: Center(
              child: FlowySvg.string(
                svgContent,
                color: color.withValues(alpha: 0.45),
                size: Size.square(dimension - 2),
              ),
            ),
          );
  }
}
