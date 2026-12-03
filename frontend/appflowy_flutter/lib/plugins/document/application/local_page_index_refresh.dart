import 'dart:async';

import 'package:appflowy_backend/protobuf/flowy-document/notification.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/notification.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-notification/subject.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:appflowy_backend/rust_stream.dart';

/// Consume only notification kind, never trust its payload or expose a page
/// from it. The actual reload must independently check local scope and ACL.
bool invalidatesLocalPageIndex(SubscribeObject event, {required bool documents}) {
  switch (event.source) {
    case 'Workspace':
      return const {
        FolderNotification.DidUpdateWorkspace,
        FolderNotification.DidUpdateWorkspaceViews,
        FolderNotification.DidUpdateView,
        FolderNotification.DidUpdateChildViews,
        FolderNotification.DidDeleteView,
        FolderNotification.DidRestoreView,
        FolderNotification.DidMoveViewToTrash,
        FolderNotification.DidUpdateTrash,
        FolderNotification.DidUpdateSectionViews,
        FolderNotification.DidUpdateSharedViews,
        FolderNotification.DidUpdateSharedUsers,
      }.contains(FolderNotification.valueOf(event.ty));
    case 'Document':
      return documents &&
          DocumentNotification.valueOf(event.ty) ==
              DocumentNotification.DidReceiveUpdate;
    case 'User':
      return const {
        UserNotification.UserAuthStateChanged,
        UserNotification.DidUpdateUserProfile,
        UserNotification.DidUpdateUserWorkspace,
        UserNotification.DidOpenWorkspace,
      }.contains(UserNotification.valueOf(event.ty));
    default:
      return false;
  }
}

/// One in-flight scan per panel, with immediate invalidation of displayed
/// results and trailing debounce of bursts. A stopped scan is allowed to
/// drain, but its caller must discard results via its generation guard.
class LocalPageIndexRefresh {
  LocalPageIndexRefresh({
    required this.onInvalidate,
    required this.reload,
    required this.documents,
    this.onChange,
    this.debounce = const Duration(milliseconds: 350),
    Stream<SubscribeObject>? events,
  }) : _events = events;

  final void Function() onInvalidate;
  final Future<void> Function() reload;
  final bool documents;
  final void Function(SubscribeObject?)? onChange;
  final Duration debounce;
  final Stream<SubscribeObject>? _events;

  StreamSubscription<SubscribeObject>? _subscription;
  Timer? _timer;
  bool _active = false;
  bool _running = false;
  bool _dirty = false;

  void start() {
    if (_active) return;
    _active = true;
    final events = _events ?? RustStreamReceiver.shared.observable.stream;
    _subscription = events.listen((event) {
      if (invalidatesLocalPageIndex(event, documents: documents)) {
        request(event: event);
      }
    });
    request(immediate: true);
  }

  void request({bool immediate = false, SubscribeObject? event}) {
    if (!_active) return;
    onChange?.call(event);
    onInvalidate();
    _dirty = true;
    _timer?.cancel();
    _timer = null;
    if (immediate) {
      unawaited(_drain());
    } else {
      _timer = Timer(debounce, () {
        _timer = null;
        unawaited(_drain());
      });
    }
  }

  Future<void> _drain() async {
    if (!_active || _running || !_dirty || _timer != null) return;
    _running = true;
    _dirty = false;
    try {
      await reload();
    } finally {
      _running = false;
      if (_active && _dirty && _timer == null) unawaited(_drain());
    }
  }

  void stop() {
    _active = false;
    _dirty = false;
    _timer?.cancel();
    _timer = null;
    unawaited(_subscription?.cancel());
    _subscription = null;
  }
}
