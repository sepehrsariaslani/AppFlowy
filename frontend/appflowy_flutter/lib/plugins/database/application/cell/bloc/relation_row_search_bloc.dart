import 'dart:async';

import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:bloc/bloc.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/foundation.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

import 'relation_row_search_paging.dart';

part 'relation_row_search_bloc.freezed.dart';

enum RelationRowsLoadStatus { loading, loaded, error }

class RelationRowSearchBloc
    extends Bloc<RelationRowSearchEvent, RelationRowSearchState> {
  RelationRowSearchBloc({
    required this.databaseId,
  }) : super(RelationRowSearchState.initial()) {
    _dispatch();
    _init();
  }

  final String databaseId;
  final List<RelatedRowDataPB> allRows = [];
  final ValueNotifier<RelationRowsLoadStatus> loadStatus =
      ValueNotifier(RelationRowsLoadStatus.loading);
  final ValueNotifier<int> visibleRowsCount =
      ValueNotifier(relationRowSearchPageSize);
  String _query = '';
  int _loadGeneration = 0;

  void _dispatch() {
    on<RelationRowSearchEvent>(
      (event, emit) {
        event.when(
          didUpdateRowList: (List<RelatedRowDataPB> rowList) {
            allRows
              ..clear()
              ..addAll(rowList);
            visibleRowsCount.value = relationRowSearchPageSize;
            final filteredRows = _filterRows(_query);
            final focusedRowId = filteredRows.any(
              (row) => row.rowId == state.focusedRowId,
            )
                ? state.focusedRowId
                : filteredRows.firstOrNull?.rowId;
            emit(
              state.copyWith(
                filteredRows: filteredRows,
                focusedRowId: focusedRowId,
              ),
            );
            loadStatus.value = RelationRowsLoadStatus.loaded;
          },
          updateFilter: (String filter) => _updateFilter(filter, emit),
          updateFocusedOption: (String rowId) {
            emit(state.copyWith(focusedRowId: rowId));
          },
          focusPreviousOption: () => _focusOption(true, emit),
          focusNextOption: () => _focusOption(false, emit),
        );
      },
    );
  }

  void _init() {
    unawaited(_loadRows());
  }

  Future<void> retryLoad() => _loadRows();

  void loadMore() {
    visibleRowsCount.value = nextRelationRowsVisibleCount(
      currentCount: visibleRowsCount.value,
      totalCount: state.filteredRows.length,
    );
  }

  Future<void> _loadRows() async {
    final generation = ++_loadGeneration;
    loadStatus.value = RelationRowsLoadStatus.loading;
    final payload = DatabaseIdPB(value: databaseId);
    final result = await DatabaseEventGetRelatedDatabaseRows(payload).send();
    if (isClosed || generation != _loadGeneration) return;
    result.fold(
      (data) => add(RelationRowSearchEvent.didUpdateRowList(data.rows)),
      (err) {
        Log.error(err);
        loadStatus.value = RelationRowsLoadStatus.error;
      },
    );
  }

  void _updateFilter(String filter, Emitter<RelationRowSearchState> emit) {
    _query = filter;
    visibleRowsCount.value = relationRowSearchPageSize;
    final rows = _filterRows(filter);

    final focusedRowId = rows.isEmpty
        ? null
        : rows.any((row) => row.rowId == state.focusedRowId)
            ? state.focusedRowId
            : rows.first.rowId;

    emit(
      state.copyWith(
        filteredRows: rows,
        focusedRowId: focusedRowId,
      ),
    );
  }

  List<RelatedRowDataPB> _filterRows(String filter) {
    return filterRelationRows(
      rows: allRows,
      query: filter,
      titleOf: (row) => row.name,
      emptyTitleFallback: filter.trim().isEmpty
          ? null
          : LocaleKeys.grid_row_titlePlaceholder.tr(),
    );
  }

  void _focusOption(bool previous, Emitter<RelationRowSearchState> emit) {
    if (state.filteredRows.isEmpty) {
      return;
    }

    final rowIds = state.filteredRows.map((e) => e.rowId).toList();
    final currentIndex = state.focusedRowId == null
        ? -1
        : rowIds.indexWhere((id) => id == state.focusedRowId);

    // If the current index is -1, it means that the focused row is not in the list of row ids.
    // In this case, we set the new index to the last index if previous is true, otherwise to 0.
    final newIndex = currentIndex == -1
        ? (previous ? rowIds.length - 1 : 0)
        : (currentIndex + (previous ? -1 : 1)) % rowIds.length;

    while (newIndex >= visibleRowsCount.value &&
        visibleRowsCount.value < state.filteredRows.length) {
      visibleRowsCount.value = nextRelationRowsVisibleCount(
        currentCount: visibleRowsCount.value,
        totalCount: state.filteredRows.length,
      );
    }

    emit(state.copyWith(focusedRowId: rowIds[newIndex]));
  }

  @override
  Future<void> close() async {
    await super.close();
    loadStatus.dispose();
    visibleRowsCount.dispose();
  }
}

@freezed
class RelationRowSearchEvent with _$RelationRowSearchEvent {
  const factory RelationRowSearchEvent.didUpdateRowList(
    List<RelatedRowDataPB> rowList,
  ) = _DidUpdateRowList;
  const factory RelationRowSearchEvent.updateFilter(String filter) =
      _UpdateFilter;
  const factory RelationRowSearchEvent.updateFocusedOption(
    String rowId,
  ) = _UpdateFocusedOption;
  const factory RelationRowSearchEvent.focusPreviousOption() =
      _FocusPreviousOption;
  const factory RelationRowSearchEvent.focusNextOption() = _FocusNextOption;
}

@freezed
class RelationRowSearchState with _$RelationRowSearchState {
  const factory RelationRowSearchState({
    required List<RelatedRowDataPB> filteredRows,
    required String? focusedRowId,
  }) = _RelationRowSearchState;

  factory RelationRowSearchState.initial() => const RelationRowSearchState(
        filteredRows: [],
        focusedRowId: null,
      );
}
