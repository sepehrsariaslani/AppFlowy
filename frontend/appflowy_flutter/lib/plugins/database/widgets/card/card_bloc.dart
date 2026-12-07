import 'dart:async';

import 'package:appflowy/plugins/database/application/row/row_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter/foundation.dart';

import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_cache.dart';
import 'package:appflowy/plugins/database/widgets/setting/field_visibility_extension.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

part 'card_bloc.freezed.dart';

class CardBloc extends Bloc<CardEvent, CardState> {
  CardBloc({
    required this.fieldController,
    required this.groupFieldId,
    required this.viewId,
    required bool isEditing,
    required this.rowController,
    this.feedMode = false,
    this.forcePrimary = false,
    this.visiblePropertyIds,
  }) : super(
          CardState.initial(
            _makeCells(
              fieldController,
              groupFieldId,
              rowController,
              feedMode: feedMode,
              forcePrimary: forcePrimary,
              visiblePropertyIds: visiblePropertyIds,
            ),
            isEditing,
            rowController.rowMeta,
          ),
        ) {
    rowController.initialize();
    _dispatch();
  }

  final FieldController fieldController;
  final String? groupFieldId;
  final String viewId;
  final RowController rowController;
  final bool feedMode;
  final bool forcePrimary;
  final Set<String>? visiblePropertyIds;

  VoidCallback? _rowCallback;

  @override
  Future<void> close() async {
    if (_rowCallback != null) {
      _rowCallback = null;
    }
    await rowController.dispose();
    return super.close();
  }

  void _dispatch() {
    on<CardEvent>(
      (event, emit) async {
        await event.when(
          initial: () async {
            await _startListening();
          },
          didReceiveCells: (cells, reason) async {
            emit(
              state.copyWith(
                cells: cells,
                changeReason: reason,
              ),
            );
          },
          setIsEditing: (bool isEditing) {
            if (isEditing != state.isEditing) {
              emit(state.copyWith(isEditing: isEditing));
            }
          },
          didUpdateRowMeta: (rowMeta) {
            emit(state.copyWith(rowMeta: rowMeta));
          },
        );
      },
    );
  }

  Future<void> _startListening() async {
    rowController.addListener(
      onRowChanged: (cellMap, reason) {
        if (!isClosed) {
          final cells =
              _makeCells(fieldController, groupFieldId, rowController,
                  feedMode: feedMode,
                  forcePrimary: forcePrimary,
                  visiblePropertyIds: visiblePropertyIds,);
          add(CardEvent.didReceiveCells(cells, reason));
        }
      },
      onMetaChanged: () {
        if (!isClosed) {
          add(CardEvent.didUpdateRowMeta(rowController.rowMeta));
        }
      },
    );
  }
}

List<CellMeta> _makeCells(
  FieldController fieldController,
  String? groupFieldId,
  RowController rowController, {
  bool feedMode = false,
  bool forcePrimary = false,
  Set<String>? visiblePropertyIds,
}) {
  // Apply view-specific visibility when supplied; otherwise use database field
  // visibility. Cards always omit their grouping field.
  final cellContext = rowController.loadCells();

  cellContext.removeWhere((cellContext) {
    final fieldInfo = fieldController.getField(cellContext.fieldId);
    return fieldInfo == null ||
        !isCardPropertyVisible(
          fieldId: cellContext.fieldId,
          isPrimary: fieldInfo.isPrimary,
          forcePrimary: forcePrimary,
          feedMode: feedMode,
          globallyVisible: fieldInfo.visibility?.isVisibleState() ?? false,
          visiblePropertyIds: visiblePropertyIds,
        ) ||
        (groupFieldId != null && cellContext.fieldId == groupFieldId);
  });
  if (feedMode || forcePrimary) {
    final index = cellContext.indexWhere((cell) =>
        fieldController.getField(cell.fieldId)?.isPrimary == true,);
    if (index > 0) cellContext.insert(0, cellContext.removeAt(index));
  }
  return cellContext
      .map(
        (cellCtx) => CellMeta(
          fieldId: cellCtx.fieldId,
          rowId: cellCtx.rowId,
          fieldType: fieldController.getField(cellCtx.fieldId)!.fieldType,
        ),
      )
      .toList();
}

bool isCardPropertyVisible({
  required String fieldId,
  required bool isPrimary,
  required bool forcePrimary,
  required bool feedMode,
  required bool globallyVisible,
  Set<String>? visiblePropertyIds,
}) {
  if ((feedMode || forcePrimary) && isPrimary) return true;
  return visiblePropertyIds?.contains(fieldId) ?? globallyVisible;
}

@freezed
class CardEvent with _$CardEvent {
  const factory CardEvent.initial() = _InitialRow;
  const factory CardEvent.setIsEditing(bool isEditing) = _IsEditing;
  const factory CardEvent.didReceiveCells(
    List<CellMeta> cells,
    ChangedReason reason,
  ) = _DidReceiveCells;
  const factory CardEvent.didUpdateRowMeta(RowMetaPB rowMeta) =
      _DidUpdateRowMeta;
}

@freezed
class CellMeta with _$CellMeta {
  const CellMeta._();

  const factory CellMeta({
    required String fieldId,
    required RowId rowId,
    required FieldType fieldType,
  }) = _DatabaseCellMeta;

  CellContext cellContext() => CellContext(fieldId: fieldId, rowId: rowId);
}

@freezed
class CardState with _$CardState {
  const factory CardState({
    required List<CellMeta> cells,
    required bool isEditing,
    required RowMetaPB rowMeta,
    ChangedReason? changeReason,
  }) = _RowCardState;

  factory CardState.initial(
    List<CellMeta> cells,
    bool isEditing,
    RowMetaPB rowMeta,
  ) =>
      CardState(
        cells: cells,
        isEditing: isEditing,
        rowMeta: rowMeta,
      );
}
