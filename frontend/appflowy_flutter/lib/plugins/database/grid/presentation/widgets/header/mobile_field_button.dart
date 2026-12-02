import 'package:appflowy/mobile/presentation/database/field/mobile_field_bottom_sheets.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_field_editor_action.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/widgets/header/desktop_field_cell.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class MobileFieldButton extends StatefulWidget {
  const MobileFieldButton.first({
    super.key,
    required this.viewId,
    required this.fieldController,
    required this.fieldInfo,
  })  : radius = const BorderRadius.only(topLeft: Radius.circular(24)),
        margin = const EdgeInsets.symmetric(vertical: 14, horizontal: 18),
        index = null;

  const MobileFieldButton({
    super.key,
    required this.viewId,
    required this.fieldController,
    required this.fieldInfo,
    required this.index,
  })  : radius = BorderRadius.zero,
        margin = const EdgeInsets.symmetric(vertical: 14, horizontal: 12);

  final String viewId;
  final int? index;
  final FieldController fieldController;
  final FieldInfo fieldInfo;
  final BorderRadius? radius;
  final EdgeInsets? margin;

  @override
  State<MobileFieldButton> createState() => _MobileFieldButtonState();
}

class _MobileFieldButtonState extends State<MobileFieldButton> {
  late final DatabaseController _databaseController;

  @override
  void initState() {
    super.initState();
    _databaseController = context.read<GridBloc>().databaseController;
    _databaseController.computedFieldsRevision
        .addListener(_onComputedFieldsChanged);
  }

  void _onComputedFieldsChanged() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _databaseController.computedFieldsRevision
        .removeListener(_onComputedFieldsChanged);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isFormula = _databaseController.isFormulaField(widget.fieldInfo.id);
    final isRollup = _databaseController.isRollupField(widget.fieldInfo.id);
    Widget child = Container(
      width: 200,
      decoration: _getDecoration(context),
      child: FlowyButton(
        onTap: () {
          if (isFormula || isRollup) {
            editComputedField(
              context: context,
              controller: _databaseController,
              fieldId: widget.fieldInfo.id,
            );
          } else if (_databaseController.shouldProtectRichTextField(
            widget.fieldInfo.id,
          )) {
            return;
          } else {
            showQuickEditField(
              context,
              widget.viewId,
              widget.fieldController,
              widget.fieldInfo,
            );
          }
        },
        radius: widget.radius,
        margin: widget.margin,
        leftIconSize: const Size.square(18),
        leftIcon: isFormula
            ? const Text('ƒx', style: TextStyle(fontWeight: FontWeight.w600))
            : isRollup
                ? const Text('Σ', style: TextStyle(fontWeight: FontWeight.w600))
                : FieldIcon(fieldInfo: widget.fieldInfo, dimension: 18),
        text: FlowyText(
          widget.fieldInfo.name,
          fontSize: 15,
          overflow: TextOverflow.ellipsis,
        ),
      ),
    );

    if (widget.index != null) {
      child = ReorderableDelayedDragStartListener(
        index: widget.index!,
        child: child,
      );
    }

    return child;
  }

  BoxDecoration? _getDecoration(BuildContext context) {
    final borderSide = BorderSide(
      color: Theme.of(context).dividerColor,
    );

    if (widget.index == null) {
      return BoxDecoration(
        borderRadius: const BorderRadiusDirectional.only(
          topStart: Radius.circular(24),
        ),
        border: BorderDirectional(
          top: borderSide,
          start: borderSide,
        ),
      );
    } else {
      return null;
    }
  }
}
