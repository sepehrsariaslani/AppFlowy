import 'dart:async';

import 'package:appflowy/shared/list_extension.dart';
import 'package:appflowy/workspace/application/recent/recent_listener.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:fixnum/fixnum.dart';
import 'package:flutter/foundation.dart';

/// This is a lazy-singleton to share recent views across the application.
///
/// Use-cases:
/// - Desktop: Command Palette recent view history
/// - Desktop: (Documents) Inline-page reference recent view history
/// - Mobile: Recent view history on home screen
///
/// See the related [LaunchTask] in [RecentServiceTask].
///
class CachedRecentService {
  CachedRecentService();

  int _generation = 0;
  int _refreshRevision = 0;
  Future<void> _resetBarrier = Future<void>.value();
  Future<List<SectionViewPB>>? _initialization;

  ValueNotifier<List<SectionViewPB>> notifier = ValueNotifier(const []);

  List<SectionViewPB> get _recentViews => notifier.value;
  set _recentViews(List<SectionViewPB> value) => notifier.value = value;

  final _listener = RecentViewsListener();

  bool isDisposed = false;

  Future<List<SectionViewPB>> recentViews() {
    if (isDisposed) return Future.value(const []);
    if (_isInitialized) return Future.value(_recentViews);
    return _initialization ??= _initialize(_generation);
  }

  Future<List<SectionViewPB>> _initialize(int generation) async {
    await _resetBarrier;
    if (!_isCurrent(generation)) return const [];
    _listener.start(recentViewsUpdated: (result) {
      if (_isCurrent(generation) && result.toNullable() != null) {
        unawaited(_refresh(generation));
      }
    },);
    try {
      await _refresh(generation);
      if (!_isCurrent(generation)) return const [];
      _isInitialized = true;
      return _recentViews;
    } finally {
      if (_isCurrent(generation)) _initialization = null;
    }
  }

  bool _isCurrent(int generation) => !isDisposed && generation == _generation;

  Future<void> _refresh(int generation) async {
    if (!_isCurrent(generation)) return;
    final revision = ++_refreshRevision;
    final result = await _readRecentViews();
    if (!_isCurrent(generation) || revision != _refreshRevision) return;
    result.fold(
      (views) => _recentViews = views.items.unique((e) => e.item.id),
      (error) => Log.error(error),
    );
  }

  /// Updates the recent views history
  Future<FlowyResult<void, FlowyError>> updateRecentViews(
    List<String> viewIds,
    bool addInRecent,
  ) async {
    final generation = _generation;
    final ids = viewIds.where((id) => id.isNotEmpty).toSet().toList();
    if (ids.isEmpty) return FlowyResult.success(null);
    final result = await FolderEventUpdateRecentViews(
      UpdateRecentViewPayloadPB(viewIds: ids, addInRecent: addInRecent),
    ).send();
    if (_isCurrent(generation) && _isInitialized) {
      await _refresh(generation);
    }
    return result;
  }

  Future<FlowyResult<RepeatedRecentViewPB, FlowyError>>
      _readRecentViews() async {
    final payload = ReadRecentViewsPB(start: Int64(), limit: Int64(100));
    final result = await FolderEventReadRecentViews(payload).send();
    return result.fold(
      (recentViews) {
        return FlowyResult.success(
          RepeatedRecentViewPB(
            // filter the space view and the orphan view
            items: recentViews.items.where(
              (e) => !e.item.isSpace && e.item.id != e.item.parentViewId,
            ),
          ),
        );
      },
      (error) => FlowyResult.failure(error),
    );
  }

  bool _isInitialized = false;

  Future<void> reset() {
    if (isDisposed) return Future.value();
    ++_generation;
    _isInitialized = false;
    _initialization = null;
    // Invalidate pending responses and clear visible history synchronously.
    // A new initialization waits until the previous listener has stopped.
    _resetBarrier = _resetBarrier.then((_) => _listener.stop());
    _recentViews = const [];
    return _resetBarrier;
  }

  Future<void> dispose() async {
    if (isDisposed) return;
    isDisposed = true;
    ++_generation;
    _initialization = null;
    await _resetBarrier;
    await _listener.stop();
    notifier.dispose();
  }
}
