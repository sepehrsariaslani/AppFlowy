import 'dart:convert';

import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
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
    final result = <String>{};
    for (final view in byId.values) {
      final visited = <String>{};
      ViewPB? node = view;
      while (node != null && visited.add(node.id)) {
        if (archived(node)) {
          result.add(view.id);
          break;
        }
        node = byId[node.parentViewId];
      }
    }
    return result;
  }

  static bool canArchive(ViewPB view) =>
      view.id.isNotEmpty && view.parentViewId.isNotEmpty &&
      view.id != view.parentViewId && !view.isSpace &&
      !view.isLocked && view.layout == ViewLayoutPB.Document;
}

/// Scoped to the active local workspace. No cloud/guest mutation is exposed.
class PageArchiveController extends ChangeNotifier {
  PageArchiveController({required this.isCurrent});
  final bool Function() isCurrent;

  bool _disposed = false;
  bool busy = false;
  bool loaded = false;
  String? error;
  List<ViewPB> _views = [];
  Set<String> _hidden = {};
  int _revision = 0;

  bool get active => !_disposed && isCurrent();
  List<ViewPB> get archivedPages => List.unmodifiable(
      _views.where(PageArchiveIndex.archived));
  bool hides(ViewPB view) => _hidden.contains(view.id) || PageArchiveIndex.archived(view);
  bool hidesId(String id) => _hidden.contains(id);

  void _replace(List<ViewPB> views) {
    _views = views;
    _hidden = PageArchiveIndex.hidden(views);
    loaded = true;
  }

  Future<void> refresh() async {
    if (!active || busy) return;
    final revision = ++_revision;
    busy = true;
    error = null;
    notifyListeners();
    try {
      final result = await ViewBackendService.getAllViews();
      if (!active || revision != _revision) return;
      result.fold((views) => _replace(views.items.toList()),
        (failure) => error = failure.msg);
    } catch (failure) {
      if (active) error = failure.toString();
    } finally {
      if (active && revision == _revision) {
        busy = false;
        notifyListeners();
      }
    }
  }

  Future<bool> setArchived(String id, bool archived) async {
    if (!active || busy || !loaded) return false;
    final revision = ++_revision;
    busy = true;
    error = null;
    notifyListeners();
    try {
      final result = await ViewBackendService.getView(id);
      if (!active || revision != _revision) return false;
      final view = result.toNullable();
      if (view == null || !PageArchiveIndex.canArchive(view)) {
        error = 'Page is unavailable or locked';
        return false;
      }
      final updated = await ViewBackendService.updateViewExtra(
        viewId: id,
        update: (extra) => PageArchiveIndex.write(extra, archived),
      );
      if (!active || revision != _revision) return false;
      if (updated.isFailure) {
        error = updated.getFailure().msg;
        return false;
      }
      final current = updated.getOrThrow();
      // Keep local presentation consistent even if the follow-up read fails.
      _replace([..._views.where((v) => v.id != id), current]);
      final refreshed = await ViewBackendService.getAllViews();
      if (!active || revision != _revision) return false;
      refreshed.fold((views) => _replace(views.items.toList()),
        (failure) => error = failure.msg);
      return true;
    } catch (failure) {
      if (active) error = failure.toString();
      return false;
    } finally {
      if (active && revision == _revision) {
        busy = false;
        notifyListeners();
      }
    }
  }

  @override
  void dispose() {
    _disposed = true;
    ++_revision;
    super.dispose();
  }
}
