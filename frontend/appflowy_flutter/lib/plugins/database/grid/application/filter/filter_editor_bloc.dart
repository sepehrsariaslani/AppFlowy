import 'dart:async';

import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/field/filter_entities.dart';
import 'package:appflowy/plugins/database/domain/filter_service.dart';
import 'package:appflowy/util/field_type_extension.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-error/protobuf.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:freezed_annotation/freezed_annotation.dart';
import 'package:nanoid/non_secure.dart';

part 'filter_editor_bloc.freezed.dart';

class FilterEditorBloc extends Bloc<FilterEditorEvent, FilterEditorState> {
  FilterEditorBloc({
    required this.viewId,
    required this.fieldController,
    this.databaseController,
  })
      : _filterBackendSvc = FilterBackendService(viewId: viewId),
        super(
          FilterEditorState.initial(
            viewId,
            fieldController.filters,
            _getCreatableFilter(
              fieldController.fieldInfos,
              databaseController,
            ),
          ),
        ) {
    _dispatch();
    _startListening();
  }

  final String viewId;
  final FieldController fieldController;
  final DatabaseController? databaseController;
  final FilterBackendService _filterBackendSvc;

  void Function(List<DatabaseFilter>)? _onFilterFn;
  void Function(List<FieldInfo>)? _onFieldFn;

  void _dispatch() {
    on<FilterEditorEvent>(
      (event, emit) async {
        await event.when(
          didReceiveFilters: (filters) {
            emit(state.copyWith(filters: filters));
          },
          didReceiveFields: (List<FieldInfo> fields) {
            emit(
              state.copyWith(
                fields: _getCreatableFilter(fields, databaseController),
              ),
            );
          },
          createFilter: (field) {
            if (isQueryUnsupportedField(field)) {
              return Future.value(
                FlowyResult.failure(
                  FlowyError(msg: 'databaseFilterTree.queryUnsupported'.tr()),
                ),
              );
            }
            if (databaseController?.isComputedField(field.id) == true) {
              return _createComputedFilter(field);
            }
            return _createDefaultFilter(null, field);
          },
          changeFilteringField: (filterId, field) {
            if (isQueryUnsupportedField(field)) {
              return Future.value(
                FlowyResult.failure(
                  FlowyError(msg: 'databaseFilterTree.queryUnsupported'.tr()),
                ),
              );
            }
            if (databaseController?.isComputedField(field.id) == true) {
              return _changeToComputedFilter(filterId, field);
            }
            if (fieldController.computedFilters
                .any((filter) => filter.filterId == filterId)) {
              return _changeToNativeFilter(filterId, field);
            }
            return _createDefaultFilter(filterId, field);
          },
          updateFilter: (filter) {
            if (fieldController.computedFilters
                .any((item) => item.filterId == filter.filterId)) {
              return databaseController!.saveComputedFilter(filter);
            }
            if (databaseController?.isComputedField(filter.fieldId) == true) {
              if (filter is! TextFilter) {
                return Future.value(
                  FlowyResult.failure(
                    FlowyError(
                      msg: 'databaseFilterTree.queryUnsupported'.tr(),
                    ),
                  ),
                );
              }
              return _migrateLegacyComputedFilter(filter);
            }
            if (isQueryUnsupportedFieldId(filter.fieldId)) {
              return Future.value(
                FlowyResult.failure(
                  FlowyError(msg: 'databaseFilterTree.queryUnsupported'.tr()),
                ),
              );
            }
            return _filterBackendSvc.updateFilter(
              filterId: filter.filterId,
              fieldId: filter.fieldId,
              fieldType: filter.fieldType,
              data: filter.writeToBuffer(),
            );
          },
          deleteFilter: (filterId) async {
            if (fieldController.computedFilters
                .any((filter) => filter.filterId == filterId)) {
              return databaseController!.deleteComputedFilter(filterId);
            }
            return _filterBackendSvc.deleteFilter(filterId: filterId);
          },
        );
      },
    );
  }

  void _startListening() {
    _onFilterFn = (filters) {
      add(FilterEditorEvent.didReceiveFilters(filters));
    };

    _onFieldFn = (fields) {
      add(FilterEditorEvent.didReceiveFields(fields));
    };

    fieldController.addListener(
      onFilters: _onFilterFn,
      onReceiveFields: _onFieldFn,
    );
    databaseController?.computedFieldsRevision
        .addListener(_onComputedFieldsChanged);
  }

  void _onComputedFieldsChanged() {
    add(FilterEditorEvent.didReceiveFields(fieldController.fieldInfos));
  }

  bool isQueryUnsupportedField(FieldInfo field) =>
      databaseController?.isQueryUnsupportedField(field.id) == true;

  bool isQueryUnsupportedFieldId(String fieldId) =>
      databaseController?.isQueryUnsupportedField(fieldId) == true;

  @override
  Future<void> close() async {
    if (_onFilterFn != null) {
      fieldController.removeListener(onFiltersListener: _onFilterFn!);
      _onFilterFn = null;
    }
    if (_onFieldFn != null) {
      fieldController.removeListener(onFieldsListener: _onFieldFn!);
      _onFieldFn = null;
    }
    databaseController?.computedFieldsRevision
        .removeListener(_onComputedFieldsChanged);
    return super.close();
  }

  Future<FlowyResult<void, FlowyError>> createChildFilter(
    String parentFilterId,
    FieldInfo field,
  ) {
    if (isQueryUnsupportedField(field)) {
      return Future.value(
        FlowyResult.failure(
          FlowyError(msg: 'Computed field query is unsupported'),
        ),
      );
    }
    if (databaseController?.isComputedField(field.id) == true) {
      return Future.value(FlowyResult.failure(
        FlowyError(msg: 'databaseFilterTree.unsupported'.tr()),
      ),);
    }
    return _createDefaultFilter(null, field, parentFilterId: parentFilterId);
  }

  Future<FlowyResult<void, FlowyError>> _createComputedFilter(
    FieldInfo field, {
    String? filterId,
  }) {
    final controller = databaseController;
    if (controller == null) {
      return Future.value(
        FlowyResult.failure(
          FlowyError(msg: 'databaseFilterTree.queryUnsupported'.tr()),
        ),
      );
    }
    final id = filterId ?? nanoid(8);
    final queryType = controller.computedScalarQueryType(field.id);
    final DatabaseFilter filter;
    if (queryType == FieldType.Number) {
      filter = NumberFilter(
        filterId: id,
        fieldId: field.id,
        fieldType: FieldType.Number,
        condition: NumberFilterConditionPB.Equal,
        content: '',
      );
    } else if (queryType == FieldType.DateTime) {
      final now = DateTime.now();
      filter = DateTimeFilter(
        filterId: id,
        fieldId: field.id,
        fieldType: FieldType.DateTime,
        condition: DateFilterConditionPB.DateStartsOn,
        timestamp: DateTime(now.year, now.month, now.day),
      );
    } else {
      filter = TextFilter(
        filterId: id,
        fieldId: field.id,
        fieldType: FieldType.RichText,
        condition: TextFilterConditionPB.TextContains,
        content: '',
      );
    }
    return controller.saveComputedFilter(filter);
  }

  Future<FlowyResult<void, FlowyError>> _changeToComputedFilter(
    String filterId,
    FieldInfo field,
  ) async {
    if (_isNestedFilter(filterId)) {
      return FlowyResult.failure(
        FlowyError(msg: 'databaseFilterTree.unsupported'.tr()),
      );
    }
    final previous = fieldController.nativeFilters
        .where((filter) => filter.filterId == filterId)
        .firstOrNull;
    final previousComputed = fieldController.computedFilters
        .where((filter) => filter.filterId == filterId)
        .firstOrNull;
    final computedFilterId = previousComputed?.filterId ?? nanoid(8);
    final saved = await _createComputedFilter(
      field,
      filterId: computedFilterId,
    );
    if (saved.isFailure || previous == null) return saved;
    final deleted = await _filterBackendSvc.deleteFilter(filterId: filterId);
    if (deleted.isFailure) {
      await databaseController!.deleteComputedFilter(computedFilterId);
    }
    return deleted;
  }

  bool _isNestedFilter(String filterId) {
    bool visit(FilterPB node, bool nested) {
      if (node.id == filterId) return nested;
      return node.children.any((child) => visit(child, true));
    }

    return fieldController.filterTree.any((root) => visit(root, false));
  }

  Future<FlowyResult<void, FlowyError>> _changeToNativeFilter(
    String filterId,
    FieldInfo field,
  ) async {
    final removed = await databaseController!.deleteComputedFilter(filterId);
    if (removed.isFailure) return removed;
    return _createDefaultFilter(filterId, field);
  }

  Future<FlowyResult<void, FlowyError>> _migrateLegacyComputedFilter(
    TextFilter filter,
  ) async {
    if (_isNestedFilter(filter.filterId)) {
      return FlowyResult.failure(
        FlowyError(msg: 'databaseFilterTree.unsupported'.tr()),
      );
    }
    final controller = databaseController;
    if (controller == null) {
      return FlowyResult.failure(
        FlowyError(msg: 'databaseFilterTree.queryUnsupported'.tr()),
      );
    }
    final saved = await controller.saveComputedFilter(filter);
    if (saved.isFailure) return saved;
    final removed = await _filterBackendSvc.deleteFilter(
      filterId: filter.filterId,
    );
    if (removed.isFailure) {
      await controller.deleteComputedFilter(filter.filterId);
    }
    return removed;
  }

  Future<FlowyResult<void, FlowyError>> _createDefaultFilter(
    String? filterId,
    FieldInfo field, {
    String? parentFilterId,
  }) async {
    if (isQueryUnsupportedField(field)) {
      return FlowyResult.failure(
        FlowyError(msg: 'Computed field query is unsupported'),
      );
    }
    final fieldId = field.id;
    switch (field.fieldType) {
      case FieldType.Checkbox:
        return _filterBackendSvc.insertCheckboxFilter(
          filterId: filterId,
          parentFilterId: parentFilterId,
          fieldId: fieldId,
          condition: CheckboxFilterConditionPB.IsChecked,
        );
      case FieldType.DateTime:
      case FieldType.LastEditedTime:
      case FieldType.CreatedTime:
        final now = DateTime.now();
        final timestamp =
            DateTime(now.year, now.month, now.day).millisecondsSinceEpoch ~/
                1000;
        return _filterBackendSvc.insertDateFilter(
          filterId: filterId,
          parentFilterId: parentFilterId,
          fieldId: fieldId,
          fieldType: field.fieldType,
          condition: DateFilterConditionPB.DateStartsOn,
          timestamp: timestamp,
        );
      case FieldType.MultiSelect:
        return _filterBackendSvc.insertSelectOptionFilter(
          filterId: filterId,
          parentFilterId: parentFilterId,
          fieldId: fieldId,
          condition: SelectOptionFilterConditionPB.OptionContains,
          fieldType: FieldType.MultiSelect,
        );
      case FieldType.Checklist:
        return _filterBackendSvc.insertChecklistFilter(
          filterId: filterId,
          parentFilterId: parentFilterId,
          fieldId: fieldId,
          condition: ChecklistFilterConditionPB.IsIncomplete,
        );
      case FieldType.Number:
        return _filterBackendSvc.insertNumberFilter(
          filterId: filterId,
          parentFilterId: parentFilterId,
          fieldId: fieldId,
          condition: NumberFilterConditionPB.Equal,
        );
      case FieldType.Time:
        return _filterBackendSvc.insertTimeFilter(
          filterId: filterId,
          parentFilterId: parentFilterId,
          fieldId: fieldId,
          condition: NumberFilterConditionPB.Equal,
        );
      case FieldType.RichText:
        return _filterBackendSvc.insertTextFilter(
          filterId: filterId,
          parentFilterId: parentFilterId,
          fieldId: fieldId,
          condition: TextFilterConditionPB.TextContains,
          content: '',
        );
      case FieldType.SingleSelect:
        return _filterBackendSvc.insertSelectOptionFilter(
          filterId: filterId,
          parentFilterId: parentFilterId,
          fieldId: fieldId,
          condition: SelectOptionFilterConditionPB.OptionIs,
          fieldType: FieldType.SingleSelect,
        );
      case FieldType.URL:
        return _filterBackendSvc.insertURLFilter(
          filterId: filterId,
          parentFilterId: parentFilterId,
          fieldId: fieldId,
          condition: TextFilterConditionPB.TextContains,
        );
      case FieldType.Media:
        return _filterBackendSvc.insertMediaFilter(
          filterId: filterId,
          parentFilterId: parentFilterId,
          fieldId: fieldId,
          condition: MediaFilterConditionPB.MediaIsNotEmpty,
        );
      default:
        throw UnimplementedError();
    }
  }
}

@freezed
class FilterEditorEvent with _$FilterEditorEvent {
  const factory FilterEditorEvent.didReceiveFilters(
    List<DatabaseFilter> filters,
  ) = _DidReceiveFilters;
  const factory FilterEditorEvent.didReceiveFields(List<FieldInfo> fields) =
      _DidReceiveFields;
  const factory FilterEditorEvent.createFilter(FieldInfo field) = _CreateFilter;
  const factory FilterEditorEvent.updateFilter(DatabaseFilter filter) =
      _UpdateFilter;
  const factory FilterEditorEvent.changeFilteringField(
    String filterId,
    FieldInfo field,
  ) = _ChangeFilteringField;
  const factory FilterEditorEvent.deleteFilter(String filterId) = _DeleteFilter;
}

@freezed
class FilterEditorState with _$FilterEditorState {
  const factory FilterEditorState({
    required String viewId,
    required List<DatabaseFilter> filters,
    required List<FieldInfo> fields,
  }) = _FilterEditorState;

  factory FilterEditorState.initial(
    String viewId,
    List<DatabaseFilter> filterInfos,
    List<FieldInfo> fields,
  ) =>
      FilterEditorState(
        viewId: viewId,
        filters: filterInfos,
        fields: fields,
      );
}

List<FieldInfo> _getCreatableFilter(
  List<FieldInfo> fieldInfos,
  DatabaseController? databaseController,
) {
  final List<FieldInfo> creatableFields = List.from(fieldInfos);
  creatableFields.retainWhere(
    (field) =>
        field.fieldType.canCreateFilter &&
        !field.isGroupField &&
        databaseController?.isQueryUnsupportedField(field.id) != true,
  );
  return creatableFields;
}
