import 'dart:async';

import 'package:appflowy/core/notification/grid_notification.dart';
import 'package:appflowy/plugins/database/domain/cell_listener.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/notification.pb.dart';
import 'package:easy_localization/easy_localization.dart';

/// Local notification subscriptions for one computed relation read.
/// Subscribe before reading; invalidate on events instead of retaining a
/// result from an earlier generation. A closed database may not emit every
/// notification; this is not a server subscription or atomic ACL guarantee.
class RelatedDataWatch {
  RelatedDataWatch(this.onChanged);

  final void Function() onChanged;
  final _views = <String, DatabaseNotificationListener>{};
  final _folderViews = <String, ViewListener>{};
  final _fields = <String, DatabaseNotificationListener>{};
  final _cells = <(String, String), CellListener>{};
  bool _disposed = false;
  bool _invalidated = false;

  bool get isDisposed => _disposed;
  bool get wasInvalidated => _invalidated;
  bool get canPublish => !_disposed && !_invalidated;

  void invalidate() {
    if (_disposed) return;
    _invalidated = true;
    onChanged();
  }

  void watchView(String viewId) {
    if (_disposed || _views.containsKey(viewId)) return;
    if (_views.length >= 64) _limit();
    _views[viewId] = DatabaseNotificationListener(
      objectId: viewId,
      handler: (type, _) {
        if (type == DatabaseNotification.DidUpdateFields ||
            type == DatabaseNotification.DidUpdateRow ||
            type == DatabaseNotification.DidDeleteDatabaseView ||
            type == DatabaseNotification.DidMoveDatabaseViewToTrash) {
          invalidate();
        }
      },
    );
    _folderViews[viewId] = ViewListener(viewId: viewId)
      ..start(
        onViewUpdated: (_) => invalidate(),
        onViewDeleted: (_) => invalidate(),
        onViewMoveToTrash: (_) => invalidate(),
        onViewRestored: (_) => invalidate(),
      );
  }

  void watchFieldsAndCells(Iterable<String> fields, Iterable<String> rows) {
    if (_disposed) return;
    for (final field in fields) {
      if (!_fields.containsKey(field)) {
        if (_fields.length >= 256) _limit();
        _fields[field] = DatabaseNotificationListener(
          objectId: field,
          handler: (type, _) {
            if (type == DatabaseNotification.DidUpdateField) invalidate();
          },
        );
      }
      for (final row in rows) {
        final key = (row, field);
        if (_cells.containsKey(key)) continue;
        if (_cells.length >= 4096) _limit();
        _cells[key] = CellListener(rowId: row, fieldId: field)
          ..start(onCellChanged: (_) => invalidate());
      }
    }
  }

  Never _limit() => throw FormatException('databaseFormulaGraph.limit'.tr());

  void dispose() {
    if (_disposed) return;
    _disposed = true;
    for (final listener in _views.values) {
      unawaited(listener.stop());
    }
    for (final listener in _folderViews.values) {
      unawaited(listener.stop());
    }
    for (final listener in _fields.values) {
      unawaited(listener.stop());
    }
    for (final listener in _cells.values) {
      unawaited(listener.stop());
    }
    _views.clear();
    _folderViews.clear();
    _fields.clear();
    _cells.clear();
  }
}
