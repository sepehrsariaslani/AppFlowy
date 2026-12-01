import 'package:flutter/foundation.dart';

/// Signals that the CalendarPage which lent state to a root mobile route is
/// going away. The route must stop touching the borrowed Bloc/controller then.
class CalendarRouteLifecycle {
  bool _isActive = true;
  final Set<VoidCallback> _listeners = {};
  String? _workspaceId;
  bool _hasObservedWorkspace = false;

  bool get isActive => _isActive;

  void addListener(VoidCallback listener) {
    if (_isActive) _listeners.add(listener);
  }

  void removeListener(VoidCallback listener) => _listeners.remove(listener);

  void observeWorkspaceId(String? workspaceId) {
    if (!_hasObservedWorkspace) {
      _workspaceId = workspaceId;
      _hasObservedWorkspace = true;
      return;
    }

    final previousWorkspaceId = _workspaceId;
    _workspaceId = workspaceId;
    if (previousWorkspaceId != null && previousWorkspaceId != workspaceId) {
      invalidate();
    }
  }

  void invalidate() {
    if (!_isActive) return;
    _isActive = false;
    final listeners = List<VoidCallback>.of(_listeners);
    _listeners.clear();
    for (final listener in listeners) {
      listener();
    }
  }
}
