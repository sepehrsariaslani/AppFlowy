import 'dart:async';
import 'dart:convert';

import 'package:appflowy/core/notification/folder_notification.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';

import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/notification.pb.dart';
import 'package:appflowy_backend/rust_stream.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:flutter/foundation.dart';

/// Archive is a visibility preference on the persisted page, not Trash,
/// a move, or a change to access permissions.
class PageArchiveIndex {
  static const key = 'notion_archive_v1';

  static bool archived(ViewPB view) {
    try {
      final extra = jsonDecode(view.extra);
      return extra is Map && extra[key] == true;
    } catch (_) {
      return false;
    }
  }

  static void write(Map<String, dynamic> extra, bool archived) {
    if (archived) {
      extra[key] = true;
    } else {
      extra.remove(key);
    }
  }

  static Set<String> hidden(Iterable<ViewPB> views) {
    final byId = {for (final view in views) view.id: view};
    final resolved = <String, bool>{};
    for (final view in byId.values) {
      final path = <String>{};
      ViewPB? node = view;
      bool hidden = false;
      while (node != null) {
        final known = resolved[node.id];
        if (known != null) {
          hidden = known;
          break;
        }
        if (!path.add(node.id)) break;
        if (archived(node)) {
          hidden = true;
          break;
        }
        node = byId[node.parentViewId];
      }
      for (final id in path) {
        resolved[id] = hidden;
      }
    }
    return resolved.entries.where((e) => e.value).map((e) => e.key).toSet();
  }

  static bool canArchive(ViewPB view) =>
      view.id.isNotEmpty && view.parentViewId.isNotEmpty &&
      view.id != view.parentViewId && !view.isSpace &&
      !view.isLocked && view.layout == ViewLayoutPB.Document;
}

/// Scoped to the active local workspace. No cloud/guest mutation is exposed.
class PageArchiveController extends ChangeNotifier {
  PageArchiveController({required this.isCurrent, required this.workspaceId});
  final bool Function() isCurrent;
  final String workspaceId;

  Future<bool> _scopeConfirmed() async {
    if (!active || workspaceId.isEmpty) return false;
    final result = await FolderEventGetCurrentWorkspaceSetting().send();
    return active && result.fold((setting) => setting.workspaceId == workspaceId, (_) => false);
  }

  bool _disposed = false;
  bool busy = false;
  bool loaded = false;
  String? error;
  List<ViewPB> _views = [];
  Set<String> _hidden = {};
  Set<String> _knownIds = {};
  int _revision = 0;
  bool _refreshPending = false;
  Timer? _refreshTimer;
  StreamSubscription<dynamic>? _subscription;

  void start() {
    if (!active || _subscription != null) return;
    final parser = FolderNotificationParser(callback: (type, result) {
      if (!active || result.isFailure) return;
      switch (type) {
        case FolderNotification.DidUpdateView:
        case FolderNotification.DidUpdateChildViews:
        case FolderNotification.DidUpdateWorkspaceViews:
        case FolderNotification.DidUpdateSectionViews:
        case FolderNotification.DidMoveViewToTrash:
        case FolderNotification.DidRestoreView:
        case FolderNotification.DidDeleteView:
        case FolderNotification.DidUpdateTrash:
          _scheduleRefresh();
          break;
        default:
          break;
      }
    });
    _subscription = RustStreamReceiver.listen(parser.parse);
    unawaited(refresh());
  }

  void _scheduleRefresh() {
    if (!active) return;
    _refreshPending = true;
    _refreshTimer?.cancel();
    _refreshTimer = Timer(const Duration(milliseconds: 250), () {
      _refreshTimer = null;
      if (!busy && active) {
        _refreshPending = false;
        unawaited(refresh());
      }
    });
  }

  void _finish(int revision) {
    if (!active || revision != _revision) return;
    busy = false;
    notifyListeners();
    if (_refreshPending && _refreshTimer == null) {
      _refreshPending = false;
      unawaited(refresh());
    }
  }

  bool get active => !_disposed && isCurrent();
  List<ViewPB> get archivedPages => List.unmodifiable(
      _views.where(PageArchiveIndex.archived));
  // A fresh authoritative snapshot takes precedence over old favorites or
  // parent-child protobufs still holding the previous archive marker.
  bool hides(ViewPB view) => _knownIds.contains(view.id)
      ? _hidden.contains(view.id) : PageArchiveIndex.archived(view);
  bool hidesId(String id) => _hidden.contains(id);

  void _replace(List<ViewPB> views) {
    _views = views;
    _hidden = PageArchiveIndex.hidden(views);
    _knownIds = views.map((view) => view.id).toSet();
    loaded = true;
  }

  Future<void> refresh() async {
    if (!active) return;
    if (busy) {
      _refreshPending = true;
      return;
    }
    final revision = ++_revision;
    busy = true;
    error = null;
    notifyListeners();
    try {
      if (!await _scopeConfirmed()) return;
      final result = await ViewBackendService.getAllViews();
      if (!await _scopeConfirmed() || revision != _revision) return;
      result.fold((views) => _replace(views.items.toList()),
        (failure) => error = failure.msg);
    } catch (failure) {
      if (active) error = failure.toString();
    } finally {
      _finish(revision);
    }
  }

  Future<bool> setArchived(String id, bool archived) async {
    if (!active || busy || !loaded || !_knownIds.contains(id)) return false;
    final revision = ++_revision;
    busy = true;
    error = null;
    notifyListeners();
    try {
      if (!await _scopeConfirmed()) return false;
      final result = await ViewBackendService.getView(id);
      if (!await _scopeConfirmed() || revision != _revision) return false;
      final view = result.toNullable();
      if (view == null || !PageArchiveIndex.canArchive(view)) {
        error = 'Page is unavailable or locked';
        return false;
      }
      if (PageArchiveIndex.archived(view) == archived) return true;
      final updated = await ViewBackendService.updateViewExtra(
        viewId: id,
        update: (extra) {
          if (!active || revision != _revision) throw StateError('Archive workspace changed');
          PageArchiveIndex.write(extra, archived);
        },
      );
      if (!active || revision != _revision) return false;
      if (updated.isFailure) {
        error = updated.getFailure().msg;
        return false;
      }
      final current = updated.getOrThrow();
      if (current.id != id || PageArchiveIndex.archived(current) != archived) {
        error = 'Archive update could not be verified';
        return false;
      }
      // Keep local presentation consistent even if the follow-up read fails.
      _replace([..._views.where((v) => v.id != id), current]);
      final refreshed = await ViewBackendService.getAllViews();
      if (!await _scopeConfirmed() || revision != _revision) return false;
      refreshed.fold((views) => _replace(views.items.toList()),
        (failure) => error = failure.msg);
      return true;
    } catch (failure) {
      if (active) error = failure.toString();
      return false;
    } finally {
      _finish(revision);
    }
  }

  @override
  void dispose() {
    _disposed = true;
    ++_revision;
    _refreshTimer?.cancel();
    unawaited(_subscription?.cancel() ?? Future<void>.value());
    super.dispose();
  }
}
