import 'dart:async';

import 'package:appflowy/plugins/database/application/cell/cell_controller_builder.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/field/type_option/relation_type_option_cubit.dart';
import 'package:appflowy/plugins/database/application/field/type_option/type_option_data_parser.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:collection/collection.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

part 'relation_cell_bloc.freezed.dart';

class RelationCellBloc extends Bloc<RelationCellEvent, RelationCellState> {
  RelationCellBloc({required this.cellController})
      : super(RelationCellState.initial(cellController)) {
    _dispatch();
    _startListening();
    _init();
  }

  final RelationCellController cellController;
  void Function()? _onCellChangedFn;
  int _metadataRequest = 0;
  int _rowRequest = 0;

  String get _currentTarget =>
      cellController.getTypeOption(RelationTypeOptionDataParser()).databaseId;

  List<String>? get subtableRowLabels {
    final target = state.relatedDatabaseMeta?.databaseId;
    final marker = cellController.fieldInfo.field.relatedSubtableTargetId;
    if (marker.isEmpty || marker != target || marker != _currentTarget) return null;
    final linked = cellController.getCellData()?.rowIds.toSet() ?? <String>{};
    return state.rows.where((row) => linked.contains(row.rowId)).map((row) => row.name).toList(growable: false);
  }

  void retrySubtableRows() {
    if ((state.rowsFailed || state.rowsIncomplete) &&
        !state.rowsLoading &&
        subtableRowLabels != null) {
      _loadCellData();
    }
  }

  @override
  Future<void> close() async {
    if (_onCellChangedFn != null) {
      cellController.removeListener(
        onCellChanged: _onCellChangedFn!,
        onFieldChanged: _onFieldChangedListener,
      );
    }
    return super.close();
  }

  void _dispatch() {
    on<RelationCellEvent>(
      (event, emit) async {
        await event.when(
          didUpdateCell: (cellData) async {
            final sequence = ++_rowRequest;
            if (cellData == null ||
                cellData.rowIds.isEmpty ||
                state.relatedDatabaseMeta == null) {
              emit(
                state.copyWith(
                  rows: const [],
                  rowsLoading: false,
                  rowsFailed: false,
                  rowsIncomplete: false,
                ),
              );
              return;
            }
            final target = state.relatedDatabaseMeta!.databaseId;
            if (target != _currentTarget) return;
            final ids = cellData.rowIds.toList(growable: false);
            final retained = state.rows.where((row) => ids.contains(row.rowId)).toList(growable: false);
            emit(
              state.copyWith(
                rows: retained,
                rowsLoading: true,
                rowsFailed: false,
                rowsIncomplete: false,
              ),
            );
            final payload = GetRelatedRowDataPB(databaseId: target, rowIds: ids);
            final result =
                await DatabaseEventGetRelatedRowDatas(payload).send();
            if (emit.isDone || sequence != _rowRequest ||
                state.relatedDatabaseMeta?.databaseId != target || _currentTarget != target ||
                !const ListEquality<String>().equals(ids, cellController.getCellData()?.rowIds)) {
              return;
            }
            final rows = result.fold<List<RelatedRowDataPB>?>(
              (data) => data.rows,
              (err) {
                Log.error(err);
                return null;
              },
            );
            final loadedIds = rows?.map((row) => row.rowId).toSet();
            emit(
              state.copyWith(
                rows: rows ?? const [],
                rowsLoading: false,
                rowsFailed: rows == null,
                rowsIncomplete: loadedIds != null &&
                    ids.any((rowId) => !loadedIds.contains(rowId)),
              ),
            );
          },
          didUpdateField: (FieldInfo fieldInfo) async {
            final wrap = fieldInfo.wrapCellContent;
            if (wrap != null) {
              emit(state.copyWith(wrap: wrap));
            }
            final request = ++_metadataRequest;
            final target = _currentTarget;
            if (state.relatedDatabaseMeta?.databaseId != target) {
              _rowRequest++;
              emit(
                state.copyWith(
                  relatedDatabaseMeta: null,
                  rows: const [],
                  rowsLoading: false,
                  rowsFailed: false,
                  rowsIncomplete: false,
                ),
              );
            }
            if (target.isEmpty) return;
            final meta = await _loadDatabaseMeta(target);
            if (emit.isDone || request != _metadataRequest || target != _currentTarget) return;
            emit(
              state.copyWith(
                relatedDatabaseMeta: meta,
                rows: meta == null ? const [] : state.rows,
                rowsLoading: meta != null && state.rowsLoading,
                rowsFailed: meta != null && state.rowsFailed,
                rowsIncomplete: meta != null && state.rowsIncomplete,
              ),
            );
            _loadCellData();
          },
          selectDatabaseId: (databaseId) async {
            await _updateTypeOption(databaseId);
          },
          selectRow: (rowId) async {
            await _handleSelectRow(rowId);
          },
        );
      },
    );
  }

  void _startListening() {
    _onCellChangedFn = cellController.addListener(
      onCellChanged: (data) {
        if (!isClosed) {
          add(RelationCellEvent.didUpdateCell(data));
        }
      },
      onFieldChanged: _onFieldChangedListener,
    );
  }

  void _onFieldChangedListener(FieldInfo fieldInfo) {
    if (!isClosed) {
      add(RelationCellEvent.didUpdateField(fieldInfo));
    }
  }

  void _init() {
    add(RelationCellEvent.didUpdateField(cellController.fieldInfo));
  }

  void _loadCellData() {
    final cellData = cellController.getCellData();
    if (!isClosed && cellData != null) {
      add(RelationCellEvent.didUpdateCell(cellData));
    }
  }

  Future<void> _handleSelectRow(String rowId) async {
    final payload = RelationCellChangesetPB(
      viewId: cellController.viewId,
      cellId: CellIdPB(
        viewId: cellController.viewId,
        fieldId: cellController.fieldId,
        rowId: cellController.rowId,
      ),
    );
    if (state.rows.any((row) => row.rowId == rowId)) {
      payload.removedRowIds.add(rowId);
    } else {
      payload.insertedRowIds.add(rowId);
    }
    final result = await DatabaseEventUpdateRelationCell(payload).send();
    result.fold((l) => null, (err) => Log.error(err));
  }

  Future<DatabaseMeta?> _loadDatabaseMeta(String databaseId) async {
    final getDatabaseResult = await DatabaseEventGetDatabases().send();
    final databaseMeta = getDatabaseResult.fold<DatabaseMetaPB?>(
      (s) => s.items.firstWhereOrNull(
        (metaPB) => metaPB.databaseId == databaseId,
      ),
      (f) => null,
    );
    if (databaseMeta != null) {
      final result = await ViewBackendService.getView(databaseMeta.viewId);
      return result.fold(
        (s) => DatabaseMeta(
          databaseId: databaseId,
          viewId: databaseMeta.viewId,
          databaseName: s.name,
        ),
        (f) => null,
      );
    }
    return null;
  }

  Future<void> _updateTypeOption(String databaseId) async {
    final newDateTypeOption = RelationTypeOptionPB(
      databaseId: databaseId,
    );

    final result = await FieldBackendService.updateFieldTypeOption(
      viewId: cellController.viewId,
      fieldId: cellController.fieldInfo.id,
      typeOptionData: newDateTypeOption.writeToBuffer(),
    );
    result.fold((s) => null, (err) => Log.error(err));
  }
}

@freezed
class RelationCellEvent with _$RelationCellEvent {
  const factory RelationCellEvent.didUpdateCell(RelationCellDataPB? data) =
      _DidUpdateCell;
  const factory RelationCellEvent.didUpdateField(FieldInfo fieldInfo) =
      _DidUpdateField;
  const factory RelationCellEvent.selectDatabaseId(
    String databaseId,
  ) = _SelectDatabaseId;
  const factory RelationCellEvent.selectRow(String rowId) = _SelectRowId;
}

@freezed
class RelationCellState with _$RelationCellState {
  const factory RelationCellState({
    required DatabaseMeta? relatedDatabaseMeta,
    required List<RelatedRowDataPB> rows,
    required bool wrap,
    @Default(false) bool rowsLoading,
    @Default(false) bool rowsFailed,
    @Default(false) bool rowsIncomplete,
  }) = _RelationCellState;

  factory RelationCellState.initial(RelationCellController cellController) {
    final wrap = cellController.fieldInfo.wrapCellContent;
    return RelationCellState(
      relatedDatabaseMeta: null,
      rows: [],
      wrap: wrap ?? true,
    );
  }
}
