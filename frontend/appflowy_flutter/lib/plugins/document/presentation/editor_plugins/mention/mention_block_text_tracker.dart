import 'dart:convert';

import 'package:appflowy_backend/protobuf/flowy-document/entities.pb.dart';
import 'package:appflowy_editor/appflowy_editor.dart';

/// Applies a referenced block's YText events in arrival order while allowing
/// asynchronous page-name resolution to finish in any order.
class MentionBlockTextTracker {
  MentionBlockTextTracker({
    required Delta initialDelta,
    required this.render,
    required this.onContent,
    required this.onError,
    this.onUnavailable,
    this.onRestored,
  }) : _delta = initialDelta;

  final Future<String> Function(Delta) render;
  final void Function(String) onContent;
  final void Function(Object) onError;
  // When set, Removed invalidates pending renders without publishing an empty
  // value, so a consumer can retain the last visible snapshot for recovery.
  final void Function()? onUnavailable;
  final void Function()? onRestored;
  Delta? _delta;
  int _generation = 0;
  bool _disposed = false;

  void dispose() {
    _disposed = true;
    _generation++;
  }

  Future<void> handle(DeltaTypePB type, String value) async {
    if (_disposed) return;
    if (type == DeltaTypePB.Removed) {
      _generation++;
      _delta = null;
      final onUnavailable = this.onUnavailable;
      if (onUnavailable == null) {
        onContent('');
      } else {
        onUnavailable();
      }
      return;
    }
    if (type != DeltaTypePB.Updated && type != DeltaTypePB.Inserted) return;
    if (type == DeltaTypePB.Updated && _delta == null) return;
    if (type == DeltaTypePB.Inserted) onRestored?.call();

    try {
      final eventDelta = Delta.fromJson(jsonDecode(value));
      final next = type == DeltaTypePB.Inserted
          ? eventDelta
          : _delta!.compose(eventDelta);
      // Set the base before awaiting rendering so the next event composes
      // against all preceding updates, including those still resolving.
      _delta = next;
      final generation = ++_generation;
      final content = await render(next);
      if (!_disposed && generation == _generation) onContent(content);
    } catch (error) {
      if (!_disposed) onError(error);
    }
  }
}
