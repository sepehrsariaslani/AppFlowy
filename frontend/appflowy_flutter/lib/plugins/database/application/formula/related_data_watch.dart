import 'dart:async';

import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/notification.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/notification.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-notification/subject.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart' show UserNotification;
import 'package:appflowy_backend/rust_stream.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/widgets.dart';

enum _RelatedEvent { view, field, cell, row }

typedef _RelatedKey = (_RelatedEvent, String);

/// One Rust notification subscription for all live computed readers in this
/// isolate. Index listeners by event kind and object ID; do not decode a
/// payload, and do not broadcast ordinary cell edits to unrelated readers.
/// No data, permissions, or results are cached here.
class RelatedNotificationHub with WidgetsBindingObserver {
  RelatedNotificationHub({
    required StreamSubscription<SubscribeObject> Function(
      void Function(SubscribeObject),
    ) listen,
    bool observeLifecycle = false,
  }) : _listen = listen,
       _observeLifecycle = observeLifecycle;

  static final shared = RelatedNotificationHub(
    listen: RustStreamReceiver.listen,
    observeLifecycle: true,
  );

  final StreamSubscription<SubscribeObject> Function(
    void Function(SubscribeObject),
  ) _listen;
  final bool _observeLifecycle;
  final _byKey = <_RelatedKey, Set<RelatedDataWatch>>{};
  final _byOwner = <RelatedDataWatch, Set<_RelatedKey>>{};
  StreamSubscription<SubscribeObject>? _subscription;
  int _streamGeneration = 0;

  int get activeWatchCount => _byOwner.length;
  int get activeKeyCount => _byKey.length;

  void _attach(RelatedDataWatch owner, _RelatedKey key) {
    final keys = _byOwner.putIfAbsent(owner, () => <_RelatedKey>{});
    if (!keys.add(key)) return;
    _byKey.putIfAbsent(key, () => <RelatedDataWatch>{}).add(owner);
    if (_subscription == null) {
      final generation = ++_streamGeneration;
      _subscription = _listen((event) {
        if (generation == _streamGeneration) _dispatch(event);
      });
      if (_observeLifecycle) WidgetsBinding.instance.addObserver(this);
    }
  }

  void _detach(RelatedDataWatch owner) {
    final keys = _byOwner.remove(owner);
    if (keys == null) return;
    for (final key in keys) {
      final owners = _byKey[key];
      owners?.remove(owner);
      if (owners?.isEmpty == true) _byKey.remove(key);
    }
    if (_byOwner.isEmpty) {
      // Ignore late callbacks from a cancelled stream, even if a new reader
      // starts a replacement subscription before cancellation completes.
      _streamGeneration++;
      final previous = _subscription;
      _subscription = null;
      if (_observeLifecycle) WidgetsBinding.instance.removeObserver(this);
      if (previous != null) unawaited(previous.cancel());
    }
  }

  void _notify(Iterable<RelatedDataWatch> owners) {
    // Callbacks may dispose/re-register readers synchronously.
    for (final owner in owners.toSet()) {
      try {
        owner.invalidate();
      } catch (error) {
        Log.error('Computed relation notification failed: ${error.runtimeType}');
      }
    }
  }

  void _notifyKey(_RelatedEvent kind, String id) {
    _notify(_byKey[(kind, id)] ?? const <RelatedDataWatch>{});
  }

  void _notifyAll() => _notify(_byOwner.keys);

  void _dispatch(SubscribeObject event) {
    switch (event.source) {
      case 'Database':
        final type = DatabaseNotification.valueOf(event.ty);
        switch (type) {
          case DatabaseNotification.DidUpdateCell:
            _notifyKey(_RelatedEvent.cell, event.id);
            break;
          case DatabaseNotification.DidUpdateField:
            _notifyKey(_RelatedEvent.field, event.id);
            break;
          case DatabaseNotification.DidFetchRow:
          case DatabaseNotification.DidUpdateRowMeta:
            _notifyKey(_RelatedEvent.row, event.id);
            break;
          case DatabaseNotification.DidUpdateFields:
          case DatabaseNotification.DidUpdateRow:
          case DatabaseNotification.DidDeleteDatabaseView:
          case DatabaseNotification.DidMoveDatabaseViewToTrash:
            _notifyKey(_RelatedEvent.view, event.id);
            break;
          default:
            break;
        }
        break;
      case 'Workspace':
        final type = FolderNotification.valueOf(event.ty);
        switch (type) {
          case FolderNotification.DidUpdateSharedViews:
          case FolderNotification.DidUpdateSharedUsers:
          case FolderNotification.DidUpdateSectionViews:
          case FolderNotification.DidUpdateWorkspace:
          case FolderNotification.DidUpdateWorkspaceViews:
          case FolderNotification.DidUpdateTrash:
            // These notifications can be keyed by workspace/user instead
            // of the page. Conservatively invalidate all computed readers.
            _notifyAll();
            break;
          case FolderNotification.DidUpdateView:
          case FolderNotification.DidDeleteView:
          case FolderNotification.DidRestoreView:
          case FolderNotification.DidMoveViewToTrash:
            _notifyKey(_RelatedEvent.view, event.id);
            break;
          default:
            break;
        }
        break;
      case 'User':
        final type = UserNotification.valueOf(event.ty);
        switch (type) {
          case UserNotification.UserAuthStateChanged:
          case UserNotification.DidUpdateUserProfile:
          case UserNotification.DidUpdateUserWorkspaces:
          case UserNotification.DidUpdateUserWorkspace:
          case UserNotification.DidOpenWorkspace:
            _notifyAll();
            break;
          default:
            break;
        }
        break;
      default:
        break;
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _notifyAll();
  }
}

/// One generation of a computed relation read. Invalidation is one-shot:
/// readers immediately hide stale results and create a fresh generation.
class RelatedDataWatch {
  RelatedDataWatch(
    this.onChanged, {
    RelatedNotificationHub? hub,
    Duration? revalidationInterval,
  }) : _hub = hub ?? RelatedNotificationHub.shared,
       _revalidationInterval = revalidationInterval ??
           Duration(seconds: 60 + (_nextSlot++ % 31));

  static int _nextSlot = 0;
  final void Function() onChanged;
  final RelatedNotificationHub _hub;
  final Duration _revalidationInterval;
  final _views = <String>{};
  final _fields = <String>{};
  final _cells = <(String, String)>{};
  final _rows = <String>{};
  Timer? _revalidationTimer;
  bool _disposed = false;
  bool _invalidated = false;

  bool get isDisposed => _disposed;
  bool get wasInvalidated => _invalidated;
  bool get canPublish => !_disposed && !_invalidated;

  /// A closed target may not emit every change. Re-read through the existing
  /// access/schema checks after a bounded interval, including after errors.
  /// This is a fallback, not proof of instant server revocation.
  /// Start only after a read settles, not while it is still running.
  void armRevalidation() {
    if (!canPublish || _revalidationTimer != null) return;
    _revalidationTimer = Timer(_revalidationInterval, invalidate);
  }

  void invalidate() {
    if (!canPublish) return;
    _invalidated = true;
    _revalidationTimer?.cancel();
    _revalidationTimer = null;
    _hub._detach(this);
    onChanged();
  }

  void watchView(String viewId) {
    if (!canPublish || _views.contains(viewId)) return;
    if (_views.length >= 64) _limit();
    _views.add(viewId);
    _hub._attach(this, (_RelatedEvent.view, viewId));
  }

  void watchFieldsAndCells(Iterable<String> fields, Iterable<String> rows) {
    if (!canPublish) return;
    final rowIds = rows.toSet();
    for (final row in rowIds) {
      if (_rows.contains(row)) continue;
      if (_rows.length >= 4096) _limit();
      _rows.add(row);
      _hub._attach(this, (_RelatedEvent.row, row));
    }
    for (final field in fields) {
      if (!_fields.contains(field)) {
        if (_fields.length >= 256) _limit();
        _fields.add(field);
        _hub._attach(this, (_RelatedEvent.field, field));
      }
      for (final row in rowIds) {
        final key = (row, field);
        if (_cells.contains(key)) continue;
        if (_cells.length >= 4096) _limit();
        _cells.add(key);
        _hub._attach(this, (_RelatedEvent.cell, '$row:$field'));
      }
    }
  }

  Never _limit() => throw FormatException('databaseFormulaGraph.limit'.tr());

  void dispose() {
    if (_disposed) return;
    _disposed = true;
    _revalidationTimer?.cancel();
    _revalidationTimer = null;
    _hub._detach(this);
    _views.clear();
    _fields.clear();
    _cells.clear();
    _rows.clear();
  }
}
