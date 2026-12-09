import 'dart:async';
import 'dart:collection';
import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/plugins/database/application/defines.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/application/formula/computed_group_metadata.dart';
import 'package:appflowy/plugins/database/application/formula/computed_query_metadata.dart';
import 'package:appflowy/plugins/database/application/row/row_cache.dart';
import 'package:appflowy/plugins/database/domain/field_settings_service.dart';
import 'package:appflowy/core/notification/grid_notification.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/notification.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/field_settings_entities.pb.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

bool isDashboardSourceView(ViewPB view) =>
    (view.layout == ViewLayoutPB.Grid || view.layout == ViewLayoutPB.Board ||
      view.layout == ViewLayoutPB.Calendar);

/// Existing folder permission checks reject private, trashed and unshared guest
/// views. Bind a dashboard to the current workspace and verify both pages.
class DashboardSourceAccess {
  DashboardSourceAccess({required this.dashboardViewId}) {
    _workspace = _workspaceId();
  }
  final String dashboardViewId;
  late final Future<String?> _workspace;
  final Queue<Completer<void>> _waiting = Queue();
  int _activeSnapshots = 0;

  /// Limit expensive source snapshots separately from chart cell requests.
  Future<void> withSnapshotSlot(Future<void> Function() action) async {
    if (_activeSnapshots >= 2) {
      final waiter = Completer<void>();
      _waiting.add(waiter);
      await waiter.future;
    } else {
      _activeSnapshots++;
    }
    try {
      await action();
    } finally {
      if (_waiting.isNotEmpty) {
        _waiting.removeFirst().complete();
      } else {
        _activeSnapshots--;
      }
    }
  }

  Future<String?> _workspaceId() async {
    try {
      final result = await UserBackendService.getCurrentWorkspace();
      return result.fold((workspace) => workspace.id, (_) => null);
    } catch (_) { return null; }
  }

  Future<ViewPB?> getAuthorizedView(String id) async {
    try {
      final expected = await _workspace;
      if (expected == null || await _workspaceId() != expected) return null;
      final host = await ViewBackendService.getView(dashboardViewId);
      if (host.isFailure || !isDashboardDatabaseView(host.getOrThrow())) return null;
      final result = id == dashboardViewId ? host : await ViewBackendService.getView(id);
      if (result.isFailure) return null;
      final view = result.getOrThrow();
      // No recursive dashboard sources; this dashboard's own rows are allowed.
      if (!isDashboardSourceView(view) ||
          (id != dashboardViewId && isDashboardDatabaseView(view))) {
        return null;
      }
      final access = RustPageAccessLevelRepositoryImpl();
      if (!await access.canReadPage(dashboardViewId) ||
          (id != dashboardViewId && !await access.canReadPage(id)) ||
          await _workspaceId() != expected) {
        return null;
      }
      return view;
    } catch (_) { return null; }
  }

  Future<List<DashboardSourceChoice>> listSources() async {
    final host = await getAuthorizedView(dashboardViewId);
    if (host == null) throw StateError('Dashboard not available');
    final result = await ViewBackendService.getAllViews();
    if (result.isFailure) throw StateError('Unable to list database views');
    final views = <String, ViewPB>{for (final view in result.getOrThrow().items) view.id: view, host.id: host};
    final candidates = views.values.where((view) =>
        view.id == host.id || (isDashboardSourceView(view) && !isDashboardDatabaseView(view)),);
    String breadcrumb(ViewPB view) {
      final names = <String>[];
      final seen = <String>{view.id};
      var parent = views[view.parentViewId];
      while (parent != null && seen.add(parent.id) && names.length < 20) {
        if (parent.name.isNotEmpty) names.add(parent.name);
        parent = views[parent.parentViewId];
      }
      return names.reversed.join(' / ');
    }
    final expected = await _workspace;
    if (expected == null || await _workspaceId() != expected) {
      throw StateError('Workspace changed');
    }
    final choices = candidates.map((view) => DashboardSourceChoice(view, breadcrumb(view))).toList();
    choices.sort((a, b) {
      if (a.view.id == host.id) return b.view.id == host.id ? 0 : -1;
      if (b.view.id == host.id) return 1;
      final order = a.view.name.toLowerCase().compareTo(b.view.name.toLowerCase());
      return order != 0 ? order : a.path.compareTo(b.path);
    });
    return choices;
  }
}

class DashboardSourceChoice {
  const DashboardSourceChoice(this.view, this.path);
  final ViewPB view;
  final String path;
}

/// One read-only snapshot stream per source view. It does not open or close
/// interactive database tabs. Every refresh uses the source's native filters.
class DashboardSourceSession extends Cubit<GridState> {
  DashboardSourceSession({required this.viewId, required this.access})
      : super(GridState.initial(viewId));
  final String viewId;
  final DashboardSourceAccess access;
  ViewPB? view;
  Set<String> computedFieldIds = const {};
  final List<RowInfo> _ownedRows = [];
  late final _folderListener = ViewListener(viewId: viewId);
  DatabaseNotificationListener? _databaseListener;
  Timer? _timer;
  Timer? _debounce;
  bool _running = false;
  bool _pending = false;
  bool _closed = false;
  int _revision = 0;
  bool get isReady => !_closed && !_running && view != null &&
      !state.loadingState.isLoading();

  void start() {
    _folderListener.start(
      onViewUpdated: (updated) {
        final current = view;
        if (current == null) {
          _schedule();
          return;
        }
        if (updated.extra != current.extra) {
          // The old rows may contain RichText backing cells whose computed
          // metadata just changed. Hide that snapshot before the debounce.
          invalidate();
          _schedule();
          return;
        }
        if (updated.name != current.name || updated.layout != current.layout) {
          _schedule();
        }
      },
      onViewDeleted: (_) => invalidate(),
      onViewMoveToTrash: (_) => invalidate(),
      onViewRestored: (_) => _schedule(),
    );
    _databaseListener = DatabaseNotificationListener(objectId: viewId,
      handler: (type, _) {
        switch (type) {
          case DatabaseNotification.DidDeleteDatabaseView:
          case DatabaseNotification.DidMoveDatabaseViewToTrash:
            invalidate();
          case DatabaseNotification.DidUpdateRow:
          case DatabaseNotification.DidUpdateViewRowsVisibility:
          case DatabaseNotification.DidUpdateFields:
          case DatabaseNotification.DidUpdateFilter:
          case DatabaseNotification.DidUpdateSort:
          case DatabaseNotification.DidReorderRows:
          case DatabaseNotification.DidReorderSingleRow:
          case DatabaseNotification.DidUpdateSettings:
          case DatabaseNotification.DidUpdateDatabaseLayout:
            _schedule();
          default:
            break;
        }
      },);
    // Also covers missed notifications, field changes and changed access.
    _timer = Timer.periodic(const Duration(seconds: 30), (_) {
      // A periodic tick is not a data change. A slow snapshot must be able to
      // complete even when it takes longer than the refresh interval.
      if (!_running) _schedule();
    });
    unawaited(refresh());
  }

  void _schedule() {
    if (_closed) return;
    if (_running) { _pending = true; return; }
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 220), () => unawaited(refresh()));
  }

  Set<String> _computed(ViewPB source) {
    if (source.extra.isEmpty) return {};
    return ComputedFieldMetadata.computedFieldIds(
      jsonDecode(source.extra),
    );
  }

  Future<bool> authorize() async {
    final revision = _revision;
    if (_closed || view == null || state.loadingState.isLoading()) return false;
    final fresh = await access.getAuthorizedView(viewId);
    if (_closed || revision != _revision) return false;
    if (fresh == null) {
      invalidate();
      return false;
    }
    if (view == null || fresh.extra != view!.extra) {
      // Do not authorize a title/cell read from a snapshot whose computed
      // property definitions no longer match the current view metadata.
      invalidate();
      return false;
    }
    return true;
  }

  void invalidate() {
    if (_closed) return;
    _revision++;
    _pending = false;
    _debounce?.cancel();
    view = null;
    computedFieldIds = const {};
    _disposeRows();
    emit(GridState.initial(viewId).copyWith(
      loadingState: LoadingState.finish(FlowyResult.failure(
        FlowyError(msg: 'Source unavailable'),
      ),),
    ),);
  }

  void _disposeRows() {
    for (final row in _ownedRows) { row.dispose(); }
    _ownedRows.clear();
  }

  Future<void> refresh() async {
    if (_closed) return;
    if (_running) { _pending = true; return; }
    _debounce?.cancel();
    _running = true;
    final revision = ++_revision;
    emit(state.copyWith(loadingState: const LoadingState.loading(), rowInfos: [], rowCount: 0));
    _disposeRows();
    try {
      await access.withSnapshotSlot(() async {
      if (_closed || revision != _revision) return;
      final allowed = await access.getAuthorizedView(viewId);
      if (_closed || revision != _revision) return;
      if (allowed == null) { invalidate(); return; }
      final service = DatabaseViewBackendService(viewId: viewId);
      final fieldsResult = await service.getFields();
      if (_closed || revision != _revision) return;
      final fieldSettingsResult = await FieldSettingsBackendService(
        viewId: viewId,
      ).getAllFieldSettings();
      if (_closed || revision != _revision) return;
      final rowsResult = await service.getReportRows();
      if (_closed || revision != _revision) return;
      if (fieldsResult.isFailure ||
          fieldSettingsResult.isFailure ||
          rowsResult.isFailure) {
        throw StateError('Unable to read complete source');
      }
      final fresh = await access.getAuthorizedView(viewId);
      if (_closed || revision != _revision) return;
      if (fresh == null) { invalidate(); return; }
      final fieldSettingsById = {
        for (final settings in fieldSettingsResult.getOrThrow())
          settings.fieldId: settings,
      };
      final fields = fieldsResult.getOrThrow().map((field) {
        final settings = fieldSettingsById[field.id] ??
            (FieldSettingsPB()
              ..fieldId = field.id
              ..visibility = FieldVisibility.AlwaysShown);
        return FieldInfo.initial(field).copyWith(fieldSettings: settings);
      }).toList();
      final computed = _computed(fresh);
      final computedQueries = ComputedQueryMetadata.read(fresh.extra);
      final computedGrouping = ComputedGroupMetadata.read(fresh.extra);
      if (computedQueries.filters.isNotEmpty ||
          computedQueries.sorts.isNotEmpty ||
          computedGrouping.fieldId != null) {
        throw StateError(
          'Computed query or grouping is unsupported as a dashboard source',
        );
      }
      // A filter or row change during the read invalidates this snapshot.
      // Keep results hidden and let the scheduled follow-up refresh read it.
      if (_pending) return;
      final fieldList = UnmodifiableListView<FieldInfo>(fields);
      for (final row in rowsResult.getOrThrow().items) {
        _ownedRows.add(RowInfo(fields: fieldList, rowMeta: row));
      }
      view = fresh;
      computedFieldIds = computed;
      emit(state.copyWith(fields: fields, rowInfos: List.of(_ownedRows),
        rowCount: _ownedRows.length, reason: const ChangedReason.didFetchRow(),
        loadingState: LoadingState.finish(FlowyResult.success(null)),),);
      });
    } catch (error) {
      Log.error(error);
      if (!_closed && revision == _revision) invalidate();
    } finally {
      _running = false;
      if (_pending && !_closed) { _pending = false; _schedule(); }
    }
  }

  @override
  Future<void> close() async {
    if (_closed) return;
    _closed = true;
    _revision++;
    _timer?.cancel();
    _debounce?.cancel();
    await _folderListener.stop();
    await _databaseListener?.stop();
    _disposeRows();
    await super.close();
  }
}

class DashboardSourcePicker extends StatefulWidget {
  const DashboardSourcePicker({super.key, required this.access, required this.selectedId});
  final DashboardSourceAccess access;
  final String selectedId;
  @override
  State<DashboardSourcePicker> createState() => _DashboardSourcePickerState();
}

class _DashboardSourcePickerState extends State<DashboardSourcePicker> {
  late Future<List<DashboardSourceChoice>> _sources = widget.access.listSources();
  String _search = '';
  bool _checking = false;
  bool _failed = false;

  Future<void> _choose(String id) async {
    if (_checking) return;
    setState(() { _checking = true; _failed = false; });
    final source = await widget.access.getAuthorizedView(id);
    if (!mounted) return;
    if (source != null) { Navigator.pop(context, source.id); return; }
    setState(() { _checking = false; _failed = true; });
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text('databaseDashboard.changeSource'.tr()),
    content: SizedBox(width: 440, height: 360, child: Column(children: [
      TextField(onChanged: (value) => setState(() => _search = value.trim().toLowerCase()),
        decoration: InputDecoration(prefixIcon: const Icon(Icons.search),
          hintText: 'databaseDashboard.searchSource'.tr(),),),
      if (_checking) const LinearProgressIndicator(),
      if (_failed) Text('databaseDashboard.sourceUnavailable'.tr()),
      Expanded(child: FutureBuilder<List<DashboardSourceChoice>>(
        future: _sources,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator.adaptive());
          }
          if (snapshot.hasError) {
            return Center(child: TextButton(
              onPressed: () => setState(() => _sources = widget.access.listSources()),
              child: Text('databaseDashboard.retry'.tr()),),);
          }
          final visible = (snapshot.data ?? []).where((choice) =>
              choice.view.name.toLowerCase().contains(_search) ||
              choice.path.toLowerCase().contains(_search),).toList();
          if (visible.isEmpty) return Center(child: Text('databaseDashboard.noSources'.tr()));
          return ListView.builder(itemCount: visible.length, itemBuilder: (_, index) {
            final choice = visible[index];
            final view = choice.view;
            final current = view.id == widget.access.dashboardViewId;
            return ListTile(
              leading: Icon(current ? Icons.dashboard_outlined : Icons.storage_outlined),
              title: Text(view.name.isEmpty ? 'databaseDashboard.unnamedSource'.tr() : view.name),
              subtitle: current ? Text('databaseDashboard.thisSource'.tr()) :
                Text(choice.path.isEmpty ? view.id : choice.path,
                  maxLines: 2, overflow: TextOverflow.ellipsis,),
              trailing: view.id == widget.selectedId ? const Icon(Icons.check) : null,
              enabled: !_checking, onTap: () => unawaited(_choose(view.id)),
            );
          },);
        },
      ),),
    ],),),
    actions: [TextButton(onPressed: () => Navigator.pop(context),
      child: Text('databaseDashboard.cancel'.tr()),),],
  );
}
