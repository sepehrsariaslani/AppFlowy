import 'dart:async';

import 'package:appflowy/plugins/database/application/cell/bloc/text_cell_bloc.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller_builder.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/widgets/cell/editable_cell_builder.dart';
import 'package:appflowy/plugins/database/widgets/row/cells/cell_container.dart';
import 'package:appflowy/plugins/database/widgets/cell_editor/local_ai_autofill_dialog.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../desktop_grid/desktop_grid_text_cell.dart';
import '../desktop_row_detail/desktop_row_detail_text_cell.dart';
import '../mobile_grid/mobile_grid_text_cell.dart';
import '../mobile_row_detail/mobile_row_detail_text_cell.dart';

abstract class IEditableTextCellSkin {
  const IEditableTextCellSkin();

  factory IEditableTextCellSkin.fromStyle(EditableCellStyle style) {
    return switch (style) {
      EditableCellStyle.desktopGrid => DesktopGridTextCellSkin(),
      EditableCellStyle.desktopRowDetail => DesktopRowDetailTextCellSkin(),
      EditableCellStyle.mobileGrid => MobileGridTextCellSkin(),
      EditableCellStyle.mobileRowDetail => MobileRowDetailTextCellSkin(),
    };
  }

  Widget build(
    BuildContext context,
    CellContainerNotifier cellContainerNotifier,
    ValueNotifier<bool> compactModeNotifier,
    TextCellBloc bloc,
    FocusNode focusNode,
    TextEditingController textEditingController, {
    bool readOnly = false,
  });
}

class EditableTextCell extends EditableCellWidget {
  EditableTextCell({
    super.key,
    required this.databaseController,
    required this.cellContext,
    required this.skin,
    this.readOnly = false,
  });

  final DatabaseController databaseController;
  final CellContext cellContext;
  final IEditableTextCellSkin skin;
  final bool readOnly;

  @override
  GridEditableTextCell<EditableTextCell> createState() => _TextCellState();
}

class _TextCellState extends GridEditableTextCell<EditableTextCell> {
  late final TextEditingController _textEditingController;
  late final cellBloc = TextCellBloc(
    cellController: makeCellController(
      widget.databaseController,
      widget.cellContext,
    ).as(),
    readOnly: _isReadOnly,
    isReadOnly: () => _isReadOnly,
  );

  // Hide only the legacy value behind a computed field or unsafe metadata.
  bool get _protectsBacking => widget.databaseController
      .shouldProtectRichTextField(widget.cellContext.fieldId);

  // Ordinary read-only RichText remains visible, but cannot be edited.
  bool get _isReadOnly => widget.readOnly || _protectsBacking;

  @override
  void initState() {
    super.initState();
    _textEditingController = TextEditingController(
      text: _protectsBacking ? "" : cellBloc.state.content,
    );
    widget.databaseController.computedFieldsRevision
        .addListener(_onComputedFieldsChanged);
  }

  void _onComputedFieldsChanged() {
    if (_protectsBacking) {
      _textEditingController.clear();
      focusNode.unfocus();
      if (!cellBloc.isClosed) {
        cellBloc.add(const TextCellEvent.enableEdit(false));
      }
    } else {
      _textEditingController.text = cellBloc.state.content ?? "";
    }
  }

  @override
  void dispose() {
    widget.databaseController.computedFieldsRevision
        .removeListener(_onComputedFieldsChanged);
    _textEditingController.dispose();
    cellBloc.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return BlocProvider.value(
      value: cellBloc,
      child: BlocListener<TextCellBloc, TextCellState>(
        listenWhen: (previous, current) => previous.content != current.content,
        listener: (context, state) {
          // It's essential to set the new content to the textEditingController.
          // If you don't, the old value in textEditingController will persist and
          // overwrite the correct value, leading to inconsistencies between the
          // displayed text and the actual data.
          _textEditingController.text =
              _protectsBacking ? "" : state.content ?? "";
        },
        child: Builder(
          builder: (context) {
            final cell = widget.skin.build(
              context,
              widget.cellContainerNotifier,
              widget.databaseController.compactModeNotifier,
              cellBloc,
              focusNode,
              _textEditingController,
              readOnly: widget.readOnly,
            );
            final rowDetail = widget.skin is DesktopRowDetailTextCellSkin ||
                widget.skin is MobileRowDetailTextCellSkin;
            if (!rowDetail || widget.readOnly || kIsWeb ||
                cellBloc.cellController.fieldInfo.isPrimary) {
              return cell;
            }
            return Row(
              children: [
                Expanded(child: cell),
                IconButton(
                  tooltip: 'agentAutofill.title'.tr(),
                  icon: const Icon(Icons.auto_awesome_outlined, size: 18),
                  onPressed: () async {
                    focusNode.unfocus();
                    if (_textEditingController.text.isNotEmpty ||
                        cellBloc.state.content != '') {
                      ScaffoldMessenger.maybeOf(context)?.showSnackBar(
                        SnackBar(content: Text('agentAutofill.emptyOnly'.tr())),
                      );
                      return;
                    }
                    final controller = widget.databaseController;
                    final target = widget.cellContext;
                    final viewId = controller.viewId;
                    await showLocalAiAutofill(
                      context: context,
                      viewId: viewId,
                      cell: target,
                      stillValid: () => mounted && !widget.readOnly &&
                          identical(widget.databaseController, controller) &&
                          widget.cellContext == target &&
                          controller.viewId == viewId &&
                          !controller.isDisposed && !cellBloc.isClosed,
                    );
                  },
                ),
              ],
            );
          },
        ),
      ),
    );
  }

  @override
  SingleListenerFocusNode focusNode = SingleListenerFocusNode();

  @override
  void onRequestFocus() {
    if (!_isReadOnly) focusNode.requestFocus();
  }

  @override
  String? onCopy() => _protectsBacking ? null : cellBloc.state.content;

  @override
  Future<void> focusChanged() {
    if (!_isReadOnly &&
        mounted &&
        !cellBloc.isClosed &&
        cellBloc.state.content != _textEditingController.text.trim()) {
      cellBloc
          .add(TextCellEvent.updateText(_textEditingController.text.trim()));
    }
    return super.focusChanged();
  }
}
