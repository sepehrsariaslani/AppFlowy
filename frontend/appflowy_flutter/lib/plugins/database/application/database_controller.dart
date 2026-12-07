import 'dart:async';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/application/field/field_controller.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/application/formula/computed_group_metadata.dart';
import 'package:appflowy/plugins/database/application/formula/computed_query_service.dart';
import 'package:appflowy/plugins/database/application/formula/computed_query_metadata.dart';
import 'package:appflowy/plugins/database/application/formula/formula_query_type_resolver.dart';
import 'package:appflowy/plugins/database/application/field/filter_entities.dart';
import 'package:appflowy/plugins/database/application/field/sort_entities.dart';
import 'package:appflowy/plugins/database/application/formula/related_data_watch.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/plugins/database/application/view/view_cache.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/domain/group_listener.dart';
import 'package:appflowy/plugins/database/domain/layout_service.dart';
import 'package:appflowy/plugins/database/domain/layout_setting_listener.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-error/code.pbenum.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

import 'defines.dart';
import 'row/row_cache.dart';

typedef OnGroupConfigurationChanged = void Function(List<GroupSettingPB>);
typedef OnGroupByField = void Function(List<GroupPB>);
typedef OnUpdateGroup = void Function(List<GroupPB>);
typedef OnDeleteGroup = void Function(List<String>);
typedef OnInsertGroup = void Function(InsertedGroupPB);
typedef OnGroupSummaries = void Function(List<GroupSummaryPB>);
typedef OnGroupsInvalidated = void Function();
typedef OnGroupSummariesFailed = void Function(FlowyError);

class GroupCallbacks {
  GroupCallbacks({
    this.onGroupConfigurationChanged,
    this.onGroupByField,
    this.onUpdateGroup,
    this.onDeleteGroup,
    this.onInsertGroup,
    this.onGroupSummaries,
    this.onGroupsInvalidated,
    this.onGroupSummariesFailed,
  });

  final OnGroupConfigurationChanged? onGroupConfigurationChanged;
  final OnGroupByField? onGroupByField;
  final OnUpdateGroup? onUpdateGroup;
  final OnDeleteGroup? onDeleteGroup;
  final OnInsertGroup? onInsertGroup;
  final OnGroupSummaries? onGroupSummaries;
  final OnGroupsInvalidated? onGroupsInvalidated;
  final OnGroupSummariesFailed? onGroupSummariesFailed;
}

class DatabaseLayoutSettingCallbacks {
  DatabaseLayoutSettingCallbacks({
    required this.onLayoutSettingsChanged,
  });

  final void Function(DatabaseLayoutSettingPB) onLayoutSettingsChanged;
}

class DatabaseCallbacks {
  DatabaseCallbacks({
    this.onDatabaseChanged,
    this.onNumOfRowsChanged,
    this.onFieldsChanged,
    this.onFiltersChanged,
    this.onSortsChanged,
    this.onRowsUpdated,
    this.onRowsDeleted,
    this.onRowsCreated,
  });

  OnDatabaseChanged? onDatabaseChanged;
  OnFieldsChanged? onFieldsChanged;
  OnFiltersChanged? onFiltersChanged;
  OnSortsChanged? onSortsChanged;
  OnNumOfRowsChanged? onNumOfRowsChanged;
  OnRowsDeleted? onRowsDeleted;
  OnRowsUpdated? onRowsUpdated;
  OnRowsCreated? onRowsCreated;
}

class DatabaseController {
  DatabaseController({required this.view})
      : _databaseViewBackendSvc = DatabaseViewBackendService(viewId: view.id),
        fieldController = FieldController(viewId: view.id),
        _groupListener = DatabaseGroupListener(view.id),
        databaseLayout = databaseLayoutFromViewLayout(view.layout),
        _layoutListener = DatabaseLayoutSettingListener(view.id) {
    _loadComputedFieldDefinitions(view.extra);
    _viewCache = DatabaseViewCache(
      viewId: viewId,
      fieldController: fieldController,
    );

    _listenOnRowsChanged();
    _listenOnFieldsChanged();
    _listenOnGroupChanged();
    _listenOnLayoutChanged();
  }

  bool _disposed = false;
  bool get isDisposed => _disposed;

  final ViewPB view;
  final DatabaseViewBackendService _databaseViewBackendSvc;
  final FieldController fieldController;
  DatabaseLayoutPB databaseLayout;
  DatabaseLayoutSettingPB? databaseLayoutSetting;
  late DatabaseViewCache _viewCache;

  // Callbacks
  final List<DatabaseCallbacks> _databaseCallbacks = [];
  final List<GroupCallbacks> _groupCallbacks = [];
  final List<DatabaseLayoutSettingCallbacks> _layoutCallbacks = [];
  final Set<ValueChanged<bool>> _compactModeCallbacks = {};
  final Set<VoidCallback> _disposeCallbacks = {};

  // Getters
  RowCache get rowCache => _viewCache.rowCache;

  String get viewId => view.id;

  /// Registers a callback for owners borrowing this controller's caches.
  /// Late registrations run immediately after disposal has started.
  void addOnDisposeListener(VoidCallback callback) {
    if (_disposed) {
      try {
        callback();
      } catch (error) {
        Log.error('DatabaseController dispose callback failed: $error');
      }
      return;
    }
    _disposeCallbacks.add(callback);
  }

  void removeOnDisposeListener(VoidCallback callback) {
    _disposeCallbacks.remove(callback);
  }

  bool get _usesPagedGroups =>
      isGalleryDatabaseView(view) || isListDatabaseView(view);

  // Listener
  final DatabaseGroupListener _groupListener;
  final DatabaseLayoutSettingListener _layoutListener;

  final ValueNotifier<bool> _isLoading = ValueNotifier(true);
  final ValueNotifier<bool> _compactMode = ValueNotifier(true);
  final ValueNotifier<int> computedFieldsRevision = ValueNotifier(0);
  final ValueNotifier<int> computedGroupsRevision = ValueNotifier(0);
  String? computedQueryError;
  bool computedQueryLoading = false;
  RelatedDataWatch? _computedRelatedWatch;
  Timer? _relatedQueryTimer;
  bool _openingComputedQuery = false;
  bool _relatedQueryDirty = false;
  final Map<String, String> _formulaFields = {};
  final Map<String, RollupDefinition> _rollupFields = {};
  bool _protectAllRichTextFields = false;
  List<DatabaseFilter> _computedFilters = [];
  List<DatabaseSort> _computedSorts = [];
  String? _computedGroupFieldId;
  Set<String> _collapsedComputedGroupIds = {};
  List<ComputedQueryGroup> _computedGroups = const [];
  int _computedQueryRefreshEpoch = 0;
  bool _isRefreshingComputedQuery = false;
  bool _computedRowsSuppressed = false;

  String? formulaForField(String fieldId) => _formulaFields[fieldId];

  bool isFormulaField(String fieldId) => _formulaFields.containsKey(fieldId);

  RollupDefinition? rollupForField(String fieldId) => _rollupFields[fieldId];

  bool isRollupField(String fieldId) => _rollupFields.containsKey(fieldId);

  bool isComputedField(String fieldId) =>
      isFormulaField(fieldId) || isRollupField(fieldId);

  /// Returns the scalar query type for computed fields that can be inferred
  /// safely. Percentage Rollups are still queried on their displayed 0..100
  /// scale by the local projection.
  FieldType? computedScalarQueryType(String fieldId) {
    if (!isComputedField(fieldId)) return null;
    return FormulaQueryTypeResolver(
      formulaForField: formulaForField,
      rollupForField: rollupForField,
      fieldType: (id) => fieldController.getField(id)?.fieldType,
    ).resolve(fieldId);
  }

  bool supportsComputedFilter(DatabaseFilter filter) {
    if (!isComputedField(filter.fieldId)) return false;
    return switch (filter) {
      TextFilter() => filter.fieldType == FieldType.RichText,
      NumberFilter() =>
        filter.fieldType == FieldType.Number &&
            computedScalarQueryType(filter.fieldId) == FieldType.Number,
      DateTimeFilter() =>
        filter.fieldType == FieldType.DateTime &&
            computedScalarQueryType(filter.fieldId) == FieldType.DateTime,
      _ => false,
    };
  }

  /// Protects known computed backing cells and fails closed for this view when
  /// its computed metadata cannot be read safely.
  bool shouldProtectRichTextField(String fieldId) =>
      _protectAllRichTextFields ||
      isComputedField(fieldId);

  /// Whether this field can be offered by the current filter/sort editor.
  /// Computed fields use the raw-snapshot evaluator only in ungrouped Grid;
  /// the native engine still reads only stored cells in other layouts.
  bool isQueryUnsupportedField(String fieldId) {
    if (isComputedField(fieldId)) return !_supportsLocalComputedQuery;
    if (!_protectAllRichTextFields) return false;
    return fieldController.getField(fieldId)?.fieldType == FieldType.RichText;
  }

  bool get _supportsLocalComputedQuery =>
      isNativeGridDatabaseView(view) &&
      fieldController.groupSettings.isEmpty;

  bool get supportsLocalComputedGrouping =>
      isNativeGridDatabaseView(view) &&
      fieldController.groupSettings.isEmpty;

  bool get hasUnsupportedGroupConfiguration =>
      fieldController.groupSettings.any(
        (setting) =>
            isComputedField(setting.fieldId) ||
            shouldProtectRichTextField(setting.fieldId),
      );

  bool get hasComputedQuery =>
      _computedFilters.isNotEmpty || _computedSorts.isNotEmpty;

  bool get hasComputedGrouping => _computedGroupFieldId != null;

  String? get computedGroupFieldId => _computedGroupFieldId;

  List<ComputedQueryGroup> get computedGroups =>
      List.unmodifiable(_computedGroups);

  bool isComputedGroupCollapsed(String groupId) =>
      _collapsedComputedGroupIds.contains(groupId);

  bool get hasUnsupportedComputedQuery =>
      _hasNativeUnsupportedQuery ||
      hasComputedQuery && !_supportsLocalComputedQuery ||
      hasComputedGrouping && !supportsLocalComputedGrouping;

  bool get _hasNativeUnsupportedQuery =>
      fieldController.nativeFilters
          .any((filter) =>
              isComputedField(filter.fieldId) ||
              shouldProtectRichTextField(filter.fieldId),) ||
      fieldController.nativeSorts
          .any((sort) =>
              isComputedField(sort.fieldId) ||
              shouldProtectRichTextField(sort.fieldId),);

  /// Do not recalculate with cached definitions after a view/account/share
  /// notification. A newer definition may have a different dependency graph.
  /// This is a conservative client check, not an atomic server authorization.
  Future<void> requireCurrentComputedReadContext() async {
    if (_disposed ||
        !await RustPageAccessLevelRepositoryImpl().canReadPage(viewId)) {
      throw FormatException('databaseFormulaGraph.relatedAccessDenied'.tr());
    }
    final response = await ViewBackendService.getView(viewId);
    final latest = response.fold(
      (value) => value,
      (_) => throw FormatException('databaseFormulaGraph.relatedReadFailed'.tr()),
    );
    final definitions = ComputedFieldMetadata.readViewExtra(latest.extra).definitions;
    if (_disposed || latest.id != viewId || definitions == null ||
        _protectAllRichTextFields ||
        !const MapEquality<String, String>().equals(definitions.formulas, _formulaFields) ||
        !const DeepCollectionEquality().equals(
          definitions.rollups.map((id, definition) => MapEntry(id, definition.toJson())),
          _rollupFields.map((id, definition) => MapEntry(id, definition.toJson())),
        )) {
      throw FormatException('databaseFormulaGraph.relatedMetadataInvalid'.tr());
    }
  }

  /// Runs the computed part of a view query against one complete raw snapshot.
  /// `candidateRows` should come from the normal database query, preserving
  /// native filtering; computed filters/sorts are applied to these candidates.
  Future<FlowyResult<ComputedQueryResult, FlowyError>> queryComputedRows({
    required List<RowMetaPB> candidateRows,
    required List<DatabaseFilter> filters,
    required List<DatabaseSort> sorts,
    String? groupByFieldId,
    bool observeRelated = false,
  }) async {
    final observedEpoch = _computedQueryRefreshEpoch;
    final watch = observeRelated ? RelatedDataWatch(_onRelatedQueryChanged) : null;
    if (watch != null) {
      _computedRelatedWatch?.dispose();
      _computedRelatedWatch = watch;
    }
    try {
      // Subscribe to the source before taking the snapshot, not only after
      // the first relation target has been resolved.
      watch?.watchView(viewId);
      if (observeRelated) await requireCurrentComputedReadContext();
      final snapshotResult = await _databaseViewBackendSvc.getRawRows();
      return await snapshotResult.fold(
        (snapshot) async {
          final result = await ComputedQueryService.apply(
            databaseController: this,
            snapshot: snapshot,
            candidateRows: candidateRows,
            filters: filters,
            sorts: sorts,
            groupByFieldId: groupByFieldId,
            relatedWatch: watch,
            readCurrentSourceSnapshot: () async {
              await requireCurrentComputedReadContext();
              final result = await _databaseViewBackendSvc.getRawRows();
              final fresh = result.fold(
                (value) => value,
                (_) => throw FormatException('databaseFormulaGraph.relatedReadFailed'.tr()),
              );
              await requireCurrentComputedReadContext();
              return fresh;
            },
          );
          if (observeRelated) await requireCurrentComputedReadContext();
          if (watch != null && (!watch.canPublish ||
              observedEpoch != _computedQueryRefreshEpoch)) {
            throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
          }
          return FlowyResult<ComputedQueryResult, FlowyError>.success(result);
        },
        (error) async => FlowyResult<ComputedQueryResult, FlowyError>.failure(error),
      );
    } catch (error) {
      return FlowyResult.failure(FlowyError(msg: error.toString()));
    } finally {
      watch?.armRevalidation();
    }
  }

  Future<FlowyResult<void, FlowyError>> saveComputedFilter(
    DatabaseFilter filter,
  ) async {
    if (!supportsComputedFilter(filter) ||
        !_supportsLocalComputedQuery) {
      return FlowyResult.failure(
        FlowyError(msg: 'databaseFilterTree.queryUnsupported'.tr()),
      );
    }
    return _saveComputedQueries(
      (current) => ComputedQueryMetadata(
        filters: [
          ...current.filters.where((item) => item.filterId != filter.filterId),
          filter,
        ],
        sorts: current.sorts,
      ),
    );
  }

  Future<FlowyResult<void, FlowyError>> deleteComputedFilter(
    String filterId,
  ) {
    return _saveComputedQueries(
      (current) => ComputedQueryMetadata(
        filters: current.filters
            .where((filter) => filter.filterId != filterId)
            .toList(growable: false),
        sorts: current.sorts,
      ),
    );
  }

  Future<FlowyResult<void, FlowyError>> saveComputedSort(
    DatabaseSort sort,
  ) async {
    if (!isComputedField(sort.fieldId) || !_supportsLocalComputedQuery) {
      return FlowyResult.failure(
        FlowyError(msg: 'databaseFilterTree.queryUnsupported'.tr()),
      );
    }
    return _saveComputedQueries(
      (current) => ComputedQueryMetadata(
        filters: current.filters,
        sorts: [
          ...current.sorts.where((item) => item.sortId != sort.sortId),
          sort,
        ],
      ),
    );
  }

  Future<FlowyResult<void, FlowyError>> deleteComputedSort(String sortId) {
    return _saveComputedQueries(
      (current) => ComputedQueryMetadata(
        filters: current.filters,
        sorts: current.sorts
            .where((sort) => sort.sortId != sortId)
            .toList(growable: false),
      ),
    );
  }

  Future<FlowyResult<void, FlowyError>> deleteAllComputedSorts() =>
      _saveComputedQueries(
        (current) => ComputedQueryMetadata(
          filters: current.filters,
          sorts: const [],
        ),
      );

  Future<FlowyResult<void, FlowyError>> reorderComputedSorts(
    List<DatabaseSort> sorts,
  ) =>
      _saveComputedQueries((current) {
        // A reorder can arrive after another write. Retain newly added sorts,
        // updated conditions, and deletions rather than restoring a stale list.
        final remaining = {for (final sort in current.sorts) sort.sortId: sort};
        final ordered = <DatabaseSort>[];
        for (final sort in sorts) {
          final latest = remaining.remove(sort.sortId);
          if (latest != null) ordered.add(latest);
        }
        ordered.addAll(remaining.values);
        return ComputedQueryMetadata(filters: current.filters, sorts: ordered);
      });

  Future<FlowyResult<void, FlowyError>> setComputedGroupByField(
    String? fieldId,
  ) async {
    if (fieldId != null &&
        (!isComputedField(fieldId) || !supportsLocalComputedGrouping)) {
      return FlowyResult.failure(
        FlowyError(msg: 'databaseFilterTree.queryUnsupported'.tr()),
      );
    }
    final hadComputedGroup = hasComputedGrouping;
    final result = await ViewBackendService.updateViewExtra(
      viewId: viewId,
      authorize: _authorizeComputedQueryUpdate,
      update: (extra) {
        final current = ComputedGroupMetadata.readExtra(extra);
        ComputedGroupMetadata.write(
          extra,
          fieldId: fieldId,
          collapsedGroupIds: fieldId == current.fieldId
              ? current.collapsedGroupIds
              : <String>{},
        );
      },
    );
    return result.fold(
      (updatedView) async {
        final updated = ComputedGroupMetadata.read(updatedView.extra);
        final groupFieldChanged = _computedGroupFieldId != updated.fieldId;
        _computedGroupFieldId = updated.fieldId;
        _collapsedComputedGroupIds = Set.of(updated.collapsedGroupIds);
        if (groupFieldChanged) {
          _setComputedGroups(const []);
        }
        if (hasComputedQuery || hasComputedGrouping) {
          unawaited(refreshComputedQueryRows());
        } else if (hadComputedGroup) {
          unawaited(_restoreNativeRows());
        }
        return FlowyResult.success(null);
      },
      (error) async => FlowyResult.failure(error),
    );
  }

  Future<FlowyResult<void, FlowyError>> setComputedGroupCollapsed(
    String groupId, {
    required bool collapsed,
  }) async {
    if (!hasComputedGrouping ||
        !_computedGroups.any((group) => group.id == groupId)) {
      return FlowyResult.success(null);
    }
    final result = await ViewBackendService.updateViewExtra(
      viewId: viewId,
      authorize: _authorizeComputedQueryUpdate,
      update: (extra) {
        final current = ComputedGroupMetadata.readExtra(extra);
        if (current.fieldId != _computedGroupFieldId) {
          throw const FormatException('Computed grouping changed while saving');
        }
        final nextCollapsed = Set<String>.of(current.collapsedGroupIds);
        if (collapsed) {
          nextCollapsed.add(groupId);
        } else {
          nextCollapsed.remove(groupId);
        }
        ComputedGroupMetadata.write(
          extra,
          fieldId: current.fieldId,
          collapsedGroupIds: nextCollapsed,
        );
      },
    );
    return result.fold(
      (updatedView) {
        final updated = ComputedGroupMetadata.read(updatedView.extra);
        if (updated.fieldId != _computedGroupFieldId) {
          return FlowyResult.success(null);
        }
        _collapsedComputedGroupIds = Set.of(updated.collapsedGroupIds);
        computedGroupsRevision.value++;
        return FlowyResult.success(null);
      },
      (error) {
        Log.error(error);
        return FlowyResult.failure(error);
      },
    );
  }

  int _computedQueryWriteSequence = 0;
  int _lastAppliedComputedQueryWrite = 0;

  Future<FlowyError?> _authorizeComputedQueryUpdate() async {
    if (_disposed || !await canWriteView(viewId) || _disposed) {
      return FlowyError(
        code: ErrorCode.UserUnauthorized,
        msg: 'databaseFilterTree.permissionDenied'.tr(),
      );
    }
    return null;
  }

  Future<FlowyResult<void, FlowyError>> _saveComputedQueries(
    ComputedQueryMetadata Function(ComputedQueryMetadata) change,
  ) async {
    final sequence = ++_computedQueryWriteSequence;
    final result = await ViewBackendService.updateViewExtra(
      viewId: viewId,
      authorize: _authorizeComputedQueryUpdate,
      update: (extra) {
        final updated = change(ComputedQueryMetadata.readExtra(extra));
        ComputedQueryMetadata.write(
          extra,
          filters: updated.filters,
          sorts: updated.sorts,
        );
      },
    );
    return result.fold(
      (view) async {
        if (_disposed || sequence < _lastAppliedComputedQueryWrite) {
          return FlowyResult.success(null);
        }
        _lastAppliedComputedQueryWrite = sequence;
        final hadComputedQuery = hasComputedQuery;
        final saved = ComputedQueryMetadata.read(view.extra);
        _computedFilters = List.unmodifiable(saved.filters);
        _computedSorts = List.unmodifiable(saved.sorts);
        fieldController.setComputedQueries(
          filters: _computedFilters,
          sorts: _computedSorts,
        );
        if (hasComputedQuery || hasComputedGrouping) {
          unawaited(refreshComputedQueryRows());
        } else if (hadComputedQuery) {
          unawaited(_restoreNativeRows());
        }
        return FlowyResult.success(null);
      },
      (error) async => FlowyResult.failure(error),
    );
  }

  void _onRelatedQueryChanged() {
    if (_disposed) return;
    _computedQueryRefreshEpoch++;
    _relatedQueryDirty = true;
    if (_openingComputedQuery) return;
    computedQueryLoading = true;
    computedQueryError = null;
    rowCache.replaceRows(const []);
    _setComputedGroups(const []);
    _computedRowsSuppressed = true;
    _relatedQueryTimer?.cancel();
    _relatedQueryTimer = Timer(const Duration(milliseconds: 80), () {
      if (!_disposed) unawaited(refreshComputedQueryRows());
    });
  }

  Future<void> refreshComputedQueryRows() async {
    if (_disposed) return;
    if (_openingComputedQuery) {
      _relatedQueryDirty = true;
      _computedQueryRefreshEpoch++;
      return;
    }
    _relatedQueryTimer?.cancel();
    _relatedQueryTimer = null;
    if (!hasComputedQuery && !hasComputedGrouping &&
        !_hasNativeUnsupportedQuery) {
      _relatedQueryTimer?.cancel();
      _computedRelatedWatch?.dispose();
      _computedRelatedWatch = null;
      computedQueryError = null;
      computedQueryLoading = false;
      computedGroupsRevision.value++;
      if (_computedRowsSuppressed) unawaited(_restoreNativeRows());
      return;
    }
    final requestEpoch = ++_computedQueryRefreshEpoch;
    if ((!_supportsLocalComputedQuery && hasComputedQuery) ||
        (!supportsLocalComputedGrouping && hasComputedGrouping) ||
        _hasNativeUnsupportedQuery) {
      _computedRelatedWatch?.dispose();
      _computedRelatedWatch = null;
      computedQueryLoading = false;
      computedQueryError = 'databaseFilterTree.queryUnsupported'.tr();
      rowCache.replaceRows(const []);
      _setComputedGroups(const []);
      _computedRowsSuppressed = true;
      Log.error('databaseFilterTree.queryUnsupported'.tr());
      return;
    }
    if (_isRefreshingComputedQuery) return;
    _isRefreshingComputedQuery = true;
    _relatedQueryDirty = false;
    computedQueryLoading = true;
    computedQueryError = null;
    rowCache.replaceRows(const []);
    _setComputedGroups(const []);
    _computedRowsSuppressed = true;
    try {
      final candidateResult = await _databaseViewBackendSvc.getReportRows();
      if (_disposed || requestEpoch != _computedQueryRefreshEpoch) return;
      final candidates = candidateResult.fold(
        (result) => result.items,
        (error) {
          Log.error(error);
          return null;
        },
      );
      if (candidates == null) {
        computedQueryError = 'databaseFormulaGraph.relatedReadFailed'.tr();
        rowCache.replaceRows(const []);
        _setComputedGroups(const []);
        _computedRowsSuppressed = true;
        return;
      }
      final queryResult = await queryComputedRows(
        candidateRows: candidates,
        filters: fieldController.computedFilters,
        sorts: fieldController.computedSorts,
        groupByFieldId: _computedGroupFieldId,
        observeRelated: true,
      );
      if (_disposed || requestEpoch != _computedQueryRefreshEpoch) return;
      queryResult.fold(
        (result) {
          computedQueryError = null;
          rowCache.replaceRows(result.rows);
          _setComputedGroups(result.groups);
          _computedRowsSuppressed = false;
        },
        (error) {
          Log.error(error);
          computedQueryError = 'databaseFormulaGraph.queryFailed'.tr();
          rowCache.replaceRows(const []);
          _setComputedGroups(const []);
          _computedRowsSuppressed = true;
        },
      );
    } catch (error) {
      if (!_disposed && requestEpoch == _computedQueryRefreshEpoch) {
        Log.error(error);
        computedQueryError = 'databaseFormulaGraph.queryFailed'.tr();
        rowCache.replaceRows(const []);
        _setComputedGroups(const []);
        _computedRowsSuppressed = true;
      }
    } finally {
      _isRefreshingComputedQuery = false;
      if (!_disposed) {
        if (requestEpoch != _computedQueryRefreshEpoch) {
          unawaited(refreshComputedQueryRows());
        } else {
          computedQueryLoading = false;
          computedGroupsRevision.value++;
        }
      }
    }
  }

  Future<void> _restoreNativeRows() async {
    if (_disposed) return;
    if (_hasNativeUnsupportedQuery) {
      rowCache.replaceRows(const []);
      _computedRowsSuppressed = true;
      return;
    }
    final requestEpoch = ++_computedQueryRefreshEpoch;
    final result = await _databaseViewBackendSvc.getReportRows();
    if (_disposed ||
        requestEpoch != _computedQueryRefreshEpoch ||
        hasComputedQuery || hasComputedGrouping) {
      return;
    }
    result.fold(
      (rows) {
        rowCache.replaceRows(rows.items);
        _setComputedGroups(const []);
        _computedRowsSuppressed = false;
      },
      (error) {
        Log.error(error);
      },
    );
  }

  void _setComputedGroups(List<ComputedQueryGroup> groups) {
    _computedGroups = List.unmodifiable(groups);
    computedGroupsRevision.value++;
  }

  void _loadComputedFieldDefinitions(String rawExtra) {
    final result = ComputedFieldMetadata.readViewExtra(rawExtra);
    final definitions = result.definitions;
    if (definitions == null) {
      _protectAllRichTextFields = result.mustProtectRichText;
      Log.error(
        'Failed to read calculated database property metadata; '
        'protecting RichText cells: ${result.error}',
      );
      return;
    }

    _formulaFields
      ..clear()
      ..addAll(definitions.formulas);
    _rollupFields
      ..clear()
      ..addAll(definitions.rollups);
  }

  void setFormulaField(String fieldId, String expression) {
    _formulaFields[fieldId] = expression;
    computedFieldsRevision.value++;
    unawaited(refreshComputedQueryRows());
  }

  void setRollupField(String fieldId, RollupDefinition definition) {
    _rollupFields[fieldId] = definition;
    computedFieldsRevision.value++;
    unawaited(refreshComputedQueryRows());
  }

  void setIsLoading(bool isLoading) => _isLoading.value = isLoading;

  ValueNotifier<bool> get isLoading => _isLoading;

  void setCompactMode(bool compactMode) {
    _compactMode.value = compactMode;
    for (final callback in Set.of(_compactModeCallbacks)) {
      callback.call(compactMode);
    }
  }

  ValueNotifier<bool> get compactModeNotifier => _compactMode;

  void addListener({
    DatabaseCallbacks? onDatabaseChanged,
    DatabaseLayoutSettingCallbacks? onLayoutSettingsChanged,
    GroupCallbacks? onGroupChanged,
    ValueChanged<bool>? onCompactModeChanged,
  }) {
    if (onLayoutSettingsChanged != null) {
      _layoutCallbacks.add(onLayoutSettingsChanged);
    }

    if (onDatabaseChanged != null) {
      _databaseCallbacks.add(onDatabaseChanged);
    }

    if (onGroupChanged != null) {
      _groupCallbacks.add(onGroupChanged);
    }

    if (onCompactModeChanged != null) {
      _compactModeCallbacks.add(onCompactModeChanged);
    }
  }

  void removeListener({
    DatabaseCallbacks? onDatabaseChanged,
    DatabaseLayoutSettingCallbacks? onLayoutSettingsChanged,
    GroupCallbacks? onGroupChanged,
    ValueChanged<bool>? onCompactModeChanged,
  }) {
    if (onDatabaseChanged != null) {
      _databaseCallbacks.remove(onDatabaseChanged);
    }

    if (onLayoutSettingsChanged != null) {
      _layoutCallbacks.remove(onLayoutSettingsChanged);
    }

    if (onGroupChanged != null) {
      _groupCallbacks.remove(onGroupChanged);
    }

    if (onCompactModeChanged != null) {
      _compactModeCallbacks.remove(onCompactModeChanged);
    }
  }

  Future<FlowyResult<void, FlowyError>> open() async {
    return _databaseViewBackendSvc.openDatabase().then((result) {
      return result.fold(
        (DatabasePB database) async {
          databaseLayout = database.layoutType;

          // Load the actual database field data.
          final fieldsOrFail = await fieldController.loadFields(
            fieldIds: database.fields,
          );
          return fieldsOrFail.fold(
            (fields) async {
              try {
                final queryMetadata = ComputedQueryMetadata.read(view.extra);
                _computedFilters = queryMetadata.filters;
                _computedSorts = queryMetadata.sorts;
                final groupMetadata = ComputedGroupMetadata.read(view.extra);
                _computedGroupFieldId = groupMetadata.fieldId;
                _collapsedComputedGroupIds =
                    Set.of(groupMetadata.collapsedGroupIds);
                if (_computedGroupFieldId != null &&
                    !isComputedField(_computedGroupFieldId!)) {
                  throw const FormatException(
                    'Computed group field has no Formula or Rollup definition',
                  );
                }
                fieldController.setComputedQueries(
                  filters: _computedFilters,
                  sorts: _computedSorts,
                );
                if (hasComputedQuery || hasComputedGrouping ||
                    _hasNativeUnsupportedQuery) {
                  final querySupported =
                      (!hasComputedQuery || _supportsLocalComputedQuery) &&
                          (!hasComputedGrouping ||
                              supportsLocalComputedGrouping) &&
                          !_hasNativeUnsupportedQuery;
                  if (!querySupported) {
                    computedQueryError = 'databaseFilterTree.queryUnsupported'.tr();
                    Log.error('databaseFilterTree.queryUnsupported'.tr());
                    database.rows.clear();
                    _setComputedGroups(const []);
                    _computedRowsSuppressed = true;
                  } else {
                    // Large databases initially return only row-order metadata
                    // while the native loader hydrates rows in the background.
                    // Fetch the complete native-filtered candidate set before
                    // applying client-side computed filters and sorts.
                    final candidatesResult =
                        await _databaseViewBackendSvc.getReportRows();
                    final candidates = candidatesResult.fold(
                      (result) => result.items,
                      (error) {
                        Log.error(error);
                        return null;
                      },
                    );
                    if (candidates == null) {
                      computedQueryError = 'databaseFormulaGraph.relatedReadFailed'.tr();
                      database.rows.clear();
                      _setComputedGroups(const []);
                      _computedRowsSuppressed = true;
                    } else {
                      _openingComputedQuery = true;
                      final queryResult = await queryComputedRows(
                        candidateRows: candidates,
                        filters: _computedFilters,
                        sorts: _computedSorts,
                        groupByFieldId: _computedGroupFieldId,
                        observeRelated: true,
                      );
                      _openingComputedQuery = false;
                      queryResult.fold(
                        (result) {
                          database.rows
                            ..clear()
                            ..addAll(result.rows);
                          _setComputedGroups(result.groups);
                        },
                        (error) {
                          Log.error(error);
                          computedQueryError = 'databaseFormulaGraph.queryFailed'.tr();
                          database.rows.clear();
                          _setComputedGroups(const []);
                          _computedRowsSuppressed = true;
                        },
                      );
                    }
                  }
                }
              } catch (error) {
                _openingComputedQuery = false;
                return FlowyResult.failure(FlowyError(msg: error.toString()));
              }

              // Notify the database is changed after the fields are loaded.
              // The database won't can't be used until the fields are loaded.
              for (final callback in _databaseCallbacks) {
                callback.onDatabaseChanged?.call(database);
              }
              _viewCache.rowCache.setInitialRows(database.rows);
              if (_relatedQueryDirty) unawaited(refreshComputedQueryRows());
              await _loadGroups();
              await _loadLayoutSetting();
              return FlowyResult.success(fields);
            },
            (err) {
              Log.error(err);
              return FlowyResult.failure(err);
            },
          );
        },
        (err) => FlowyResult.failure(err),
      );
    });
  }

  Future<FlowyResult<void, FlowyError>> moveGroupRow({
    required RowMetaPB fromRow,
    required String fromGroupId,
    required String toGroupId,
    RowMetaPB? toRow,
  }) {
    return _databaseViewBackendSvc.moveGroupRow(
      fromRowId: fromRow.id,
      fromGroupId: fromGroupId,
      toGroupId: toGroupId,
      toRowId: toRow?.id,
    );
  }

  Future<FlowyResult<void, FlowyError>> moveRow({
    required String fromRowId,
    required String toRowId,
  }) {
    return _databaseViewBackendSvc.moveRow(
      fromRowId: fromRowId,
      toRowId: toRowId,
    );
  }

  Future<FlowyResult<void, FlowyError>> moveGroup({
    required String fromGroupId,
    required String toGroupId,
  }) {
    return _databaseViewBackendSvc.moveGroup(
      fromGroupId: fromGroupId,
      toGroupId: toGroupId,
    );
  }

  Future<void> updateLayoutSetting({
    BoardLayoutSettingPB? boardLayoutSetting,
    CalendarLayoutSettingPB? calendarLayoutSetting,
  }) async {
    await _databaseViewBackendSvc
        .updateLayoutSetting(
      boardLayoutSetting: boardLayoutSetting,
      calendarLayoutSetting: calendarLayoutSetting,
      layoutType: databaseLayout,
    )
        .then((result) {
      result.fold((l) => null, (r) => Log.error(r));
    });
  }

  Future<void> dispose() async {
    if (_disposed) return;
    _disposed = true;
    for (final callback in List<VoidCallback>.of(_disposeCallbacks)) {
      try {
        callback();
      } catch (error) {
        Log.error('DatabaseController dispose callback failed: $error');
      }
    }
    _disposeCallbacks.clear();
    await _databaseViewBackendSvc.closeView();
    await fieldController.dispose();
    computedFieldsRevision.dispose();
    _relatedQueryTimer?.cancel();
    _computedRelatedWatch?.dispose();
    computedGroupsRevision.dispose();
    await _groupListener.stop();
    await _viewCache.dispose();
    _databaseCallbacks.clear();
    _groupCallbacks.clear();
    _layoutCallbacks.clear();
    _compactModeCallbacks.clear();
    _isLoading.dispose();
  }

  Future<void> _loadGroups() async {
    if (hasUnsupportedComputedQuery) {
      Log.error('databaseFilterTree.queryUnsupported'.tr());
      _clearUnsupportedGroups();
      return;
    }
    if (_usesPagedGroups) {
      // Gallery/List own summary loading so initial and invalidation reads share
      // one request generation and stale open responses cannot replace a refresh.
      return;
    }

    if (hasUnsupportedGroupConfiguration) {
      Log.error('databaseFilterTree.queryUnsupported'.tr());
      _clearUnsupportedGroups();
      return;
    }

    final groupsResult = await _databaseViewBackendSvc.loadGroups();
    groupsResult.fold(
      (groups) {
        if (hasUnsupportedGroupConfiguration) {
          Log.error('databaseFilterTree.queryUnsupported'.tr());
          _clearUnsupportedGroups();
          return;
        }
        for (final callback in _groupCallbacks) {
          callback.onGroupByField?.call(groups.items);
        }
      },
      (err) => Log.error(err),
    );
  }

  void _clearUnsupportedGroups() {
    for (final callback in _groupCallbacks) {
      if (_usesPagedGroups) {
        callback.onGroupsInvalidated?.call();
      } else {
        callback.onGroupByField?.call(const []);
      }
    }
  }

  Future<void> _loadLayoutSetting() {
    return _databaseViewBackendSvc
        .getLayoutSetting(databaseLayout)
        .then((result) {
      result.fold(
        (newDatabaseLayoutSetting) {
          databaseLayoutSetting = newDatabaseLayoutSetting;

          for (final callback in _layoutCallbacks) {
            callback.onLayoutSettingsChanged(newDatabaseLayoutSetting);
          }
        },
        (r) => Log.error(r),
      );
    });
  }

  void _listenOnRowsChanged() {
    final callbacks = DatabaseViewCallbacks(
      onNumOfRowsChanged: (rows, rowByRowId, reason) {
        for (final callback in _databaseCallbacks) {
          callback.onNumOfRowsChanged?.call(rows, rowByRowId, reason);
        }
        if (reason.maybeWhen(
          reorderRows: () => true,
          reorderSingleRow: (_, __) => true,
          updateRowsVisibility: (_) => true,
          orElse: () => false,
        )) {
          unawaited(refreshComputedQueryRows());
        }
      },
      onRowsDeleted: (ids) {
        for (final callback in _databaseCallbacks) {
          callback.onRowsDeleted?.call(ids);
        }
        unawaited(refreshComputedQueryRows());
      },
      onRowsUpdated: (ids, reason) {
        for (final callback in _databaseCallbacks) {
          callback.onRowsUpdated?.call(ids, reason);
        }
        unawaited(refreshComputedQueryRows());
      },
      onRowsCreated: (ids) {
        for (final callback in _databaseCallbacks) {
          callback.onRowsCreated?.call(ids);
        }
        unawaited(refreshComputedQueryRows());
      },
    );
    _viewCache.addListener(callbacks);
  }

  void _listenOnFieldsChanged() {
    fieldController.addListener(
      onReceiveFields: (fields) {
        for (final callback in _databaseCallbacks) {
          callback.onFieldsChanged?.call(UnmodifiableListView(fields));
        }
        unawaited(refreshComputedQueryRows());
      },
      onSorts: (sorts) {
        for (final callback in _databaseCallbacks) {
          callback.onSortsChanged?.call(sorts);
        }
        unawaited(refreshComputedQueryRows());
      },
      onFilters: (filters) {
        for (final callback in _databaseCallbacks) {
          callback.onFiltersChanged?.call(filters);
        }
        unawaited(refreshComputedQueryRows());
      },
    );
  }

  void _listenOnGroupChanged() {
    _groupListener.start(
      onNumOfGroupsChanged: (result) {
        result.fold(
          (changeset) {
            if (hasUnsupportedGroupConfiguration ||
                hasUnsupportedComputedQuery) {
              _clearUnsupportedGroups();
              return;
            }
            unawaited(refreshComputedQueryRows());
            if (_usesPagedGroups) {
              for (final callback in _groupCallbacks) {
                callback.onGroupsInvalidated?.call();
              }
              return;
            }

            if (changeset.updateGroups.isNotEmpty) {
              for (final callback in _groupCallbacks) {
                callback.onUpdateGroup?.call(changeset.updateGroups);
              }
            }

            if (changeset.deletedGroups.isNotEmpty) {
              for (final callback in _groupCallbacks) {
                callback.onDeleteGroup?.call(changeset.deletedGroups);
              }
            }

            for (final insertedGroup in changeset.insertedGroups) {
              for (final callback in _groupCallbacks) {
                callback.onInsertGroup?.call(insertedGroup);
              }
            }
          },
          (r) => Log.error(r),
        );
      },
      onGroupByNewField: (result) {
        result.fold(
          (groups) {
            if (hasUnsupportedGroupConfiguration ||
                hasUnsupportedComputedQuery) {
              _clearUnsupportedGroups();
              return;
            }
            unawaited(refreshComputedQueryRows());
            if (_usesPagedGroups) {
              for (final callback in _groupCallbacks) {
                callback.onGroupsInvalidated?.call();
              }
              return;
            }

            for (final callback in _groupCallbacks) {
              callback.onGroupByField?.call(groups);
            }
          },
          (r) => Log.error(r),
        );
      },
    );
  }

  void _listenOnLayoutChanged() {
    _layoutListener.start(
      onLayoutChanged: (result) {
        result.fold(
          (newLayout) {
            databaseLayoutSetting = newLayout;
            databaseLayoutSetting?.freeze();

            for (final callback in _layoutCallbacks) {
              callback.onLayoutSettingsChanged(newLayout);
            }
          },
          (r) => Log.error(r),
        );
      },
    );
  }

  void initCompactMode(bool enableCompactMode) {
    if (_compactMode.value != enableCompactMode) {
      _compactMode.value = enableCompactMode;
    }
  }
}
