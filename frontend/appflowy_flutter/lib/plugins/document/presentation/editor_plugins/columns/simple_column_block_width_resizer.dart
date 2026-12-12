import 'package:appflowy/plugins/document/presentation/editor_configuration.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/actions/drag_to_reorder/draggable_option_button.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:universal_platform/universal_platform.dart';

import 'column_resize_logic.dart';
import '../undo_redo/notion_history.dart';

class SimpleColumnBlockWidthResizer extends StatefulWidget {
  const SimpleColumnBlockWidthResizer({
    super.key,
    required this.columnNode,
    required this.editorState,
    required this.availableWidth,
    required this.onPreview,
    this.height,
  });

  final Node columnNode;
  final EditorState editorState;
  final double availableWidth;
  final ValueChanged<Map<String, double>?> onPreview;
  final double? height;

  @override
  State<SimpleColumnBlockWidthResizer> createState() =>
      _SimpleColumnBlockWidthResizerState();
}

class _SimpleColumnBlockWidthResizerState
    extends State<SimpleColumnBlockWidthResizer> {
  bool _hovering = false;
  bool _focused = false;
  bool _dragging = false;
  bool _previousDragMenu = true;
  List<String> _ids = [];
  List<Object?> _raw = [];
  List<double> _initial = [];
  List<double> _preview = [];
  String? _parentId;
  int _index = -1;
  double _pixels = 0;
  double _width = 0;
  TextDirection _direction = TextDirection.ltr;

  Node? get _parent => widget.columnNode.parent;
  bool get _editable =>
      !widget.editorState.isDisposed && widget.editorState.editable;

  bool _snapshot() {
    final parent = _parent;
    if (!_editable || parent == null ||
        parent.type != SimpleColumnsBlockKeys.type ||
        !widget.availableWidth.isFinite || widget.availableWidth <= 0 ||
        widget.editorState.getNodeAtPath(widget.columnNode.path)?.id !=
            widget.columnNode.id) {
      return false;
    }
    final children = parent.children;
    _index = children.indexWhere((node) => node.id == widget.columnNode.id);
    if (_index < 0 || _index + 1 >= children.length) return false;
    _parentId = parent.id;
    _ids = children.map((node) => node.id).toList(growable: false);
    _raw = children.map((node) => node.attributes[SimpleColumnBlockKeys.ratio])
        .toList(growable: false);
    _initial = normalizedColumnRatios(_raw);
    _preview = List.of(_initial);
    _pixels = 0;
    _width = widget.availableWidth;
    _direction = Directionality.of(context);
    return true;
  }

  bool _stillCurrent() {
    final parent = _parent;
    if (!_editable || parent == null || parent.id != _parentId ||
        widget.editorState.getNodeAtPath(parent.path)?.id != parent.id) {
      return false;
    }
    return listEquals(_ids, parent.children.map((node) => node.id).toList()) &&
        listEquals(_raw, parent.children.map((node) =>
          node.attributes[SimpleColumnBlockKeys.ratio],).toList(),);
  }

  void _start(DragStartDetails details) {
    if (_dragging || !_snapshot()) return;
    _previousDragMenu = EditorGlobalConfiguration.enableDragMenu.value;
    EditorGlobalConfiguration.enableDragMenu.value = false;
    setState(() => _dragging = true);
  }

  void _update(DragUpdateDetails details) {
    if (!_dragging) return;
    if (!_stillCurrent()) {
      _finish(commit: false);
      return;
    }
    _pixels += _direction == TextDirection.rtl
        ? -details.delta.dx : details.delta.dx;
    _preview = resizeColumnPair(_initial, _index, _pixels, _width);
    widget.onPreview(Map.fromIterables(_ids, _preview));
  }

  Future<void> _commit() async {
    if (!_stillCurrent() || listEquals(_initial, _preview)) return;
    final parent = _parent!;
    final transaction = widget.editorState.transaction;
    for (var i = 0; i < parent.children.length; i++) {
      if (_raw[i] != _preview[i]) {
        transaction.updateNode(parent.children[i], {
          SimpleColumnBlockKeys.ratio: _preview[i],
        });
      }
    }
    if (transaction.operations.isNotEmpty) {
      // Resize is one persistent operation, not a stream of history entries.
      transaction.afterSelection = widget.editorState.selection;
      transaction.customSelectionType = widget.editorState.selectionType;
      sealEditorHistory(widget.editorState);
      await widget.editorState.apply(transaction, skipHistoryDebounce: true);
    }
  }

  Future<void> _finish({required bool commit}) async {
    if (!_dragging) return;
    _dragging = false;
    try {
      if (commit) await _commit();
    } finally {
      EditorGlobalConfiguration.enableDragMenu.value = _previousDragMenu;
      if (mounted) {
        widget.onPreview(null);
        setState(() {});
      }
    }
  }

  Future<void> _nudge(double pixels) async {
    if (_dragging || !_snapshot()) return;
    _preview = resizeColumnPair(_initial, _index, pixels, _width);
    await _commit();
  }

  Future<void> _equalize() async {
    if (_dragging || !_snapshot()) return;
    final pair = _initial[_index] + _initial[_index + 1];
    _preview[_index] = pair / 2;
    _preview[_index + 1] = pair / 2;
    await _commit();
  }

  KeyEventResult _key(FocusNode node, KeyEvent event) {
    if (event is! KeyDownEvent && event is! KeyRepeatEvent) {
      return KeyEventResult.ignored;
    }
    if (event.logicalKey == LogicalKeyboardKey.escape && _dragging) {
      _finish(commit: false);
      return KeyEventResult.handled;
    }
    if (event.logicalKey != LogicalKeyboardKey.arrowLeft &&
        event.logicalKey != LogicalKeyboardKey.arrowRight) {
      return KeyEventResult.ignored;
    }
    final right = event.logicalKey == LogicalKeyboardKey.arrowRight;
    final rtl = Directionality.of(context) == TextDirection.rtl;
    _nudge(right != rtl ? 12 : -12);
    return KeyEventResult.handled;
  }

  @override
  void dispose() {
    if (_dragging) {
      _dragging = false;
      EditorGlobalConfiguration.enableDragMenu.value = _previousDragMenu;
      final clear = widget.onPreview;
      WidgetsBinding.instance.addPostFrameCallback((_) => clear(null));
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (UniversalPlatform.isMobile) return const SizedBox.shrink();
    return ValueListenableBuilder<bool>(
      valueListenable: widget.editorState.editableNotifier,
      builder: (context, editable, child) {
        if (!editable) return const SizedBox(width: 8);
        return ValueListenableBuilder<bool>(
          valueListenable: isDraggingAppFlowyEditorBlock,
          builder: (context, blockDragging, child) {
            final visible = _dragging || _focused || (_hovering && !blockDragging);
            final color = Theme.of(context).colorScheme.primary;
            return Semantics(
              label: 'notionUi.columnResize'.tr(),
              onIncrease: () => _nudge(12),
              onDecrease: () => _nudge(-12),
              child: Focus(
                onFocusChange: (focused) {
                  if (mounted) setState(() => _focused = focused);
                },
                onKeyEvent: _key,
                child: MouseRegion(
                  cursor: SystemMouseCursors.resizeLeftRight,
                  onEnter: (_) => setState(() => _hovering = true),
                  onExit: (_) => setState(() => _hovering = false),
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onHorizontalDragStart: _start,
                    onHorizontalDragUpdate: _update,
                    onHorizontalDragEnd: (_) => _finish(commit: true),
                    onHorizontalDragCancel: () => _finish(commit: false),
                    onDoubleTap: _equalize,
                    child: SizedBox(
                      width: 8,
                      height: widget.height ?? 20,
                      child: Center(
                        child: Container(
                          width: 2,
                          height: double.infinity,
                          color: visible ? color : Colors.transparent,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            );
          },
        );
      },
    );
  }
}
