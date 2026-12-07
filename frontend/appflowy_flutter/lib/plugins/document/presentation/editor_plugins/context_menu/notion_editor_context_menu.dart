import 'dart:math' as math;

import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';

/// App-owned desktop text context menu for editor 5.2.0. The engine
/// still owns the right-click gesture and selection; this listener only
/// observes a completed secondary click, without competing in the arena.
class NotionEditorContextMenu extends StatefulWidget {
  const NotionEditorContextMenu({
    super.key,
    required this.editorState,
    required this.canEdit,
    required this.items,
    required this.child,
  });

  final EditorState editorState;
  final bool canEdit;
  final List<List<ContextMenuItem>> items;
  final Widget child;

  @override
  State<NotionEditorContextMenu> createState() =>
      _NotionEditorContextMenuState();
}

class _NotionEditorContextMenuState extends State<NotionEditorContextMenu> {
  final _portal = OverlayPortalController();
  int? _secondaryPointer;
  Offset? _pointerStart;
  int _generation = 0;
  Selection? _menuSelection;
  Offset _anchor = Offset.zero;
  List<_MenuAction> _actions = [];
  int _active = 0;

  bool get _open => _menuSelection != null && _portal.isShowing;

  @override
  void initState() {
    super.initState();
    widget.editorState.selectionNotifier.addListener(_selectionChanged);
    FocusManager.instance.addEarlyKeyEventHandler(_handleKey);
  }

  @override
  void didUpdateWidget(covariant NotionEditorContextMenu oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!identical(oldWidget.editorState, widget.editorState)) {
      oldWidget.editorState.selectionNotifier.removeListener(_selectionChanged);
      widget.editorState.selectionNotifier.addListener(_selectionChanged);
      _close();
    } else if (oldWidget.canEdit != widget.canEdit) {
      _close();
    }
  }

  @override
  void dispose() {
    ++_generation;
    FocusManager.instance.removeEarlyKeyEventHandler(_handleKey);
    widget.editorState.selectionNotifier.removeListener(_selectionChanged);
    super.dispose();
  }

  void _selectionChanged() {
    if (_menuSelection != null &&
        widget.editorState.selection != _menuSelection) {
      _close();
    }
  }

  void _close() {
    final generation = ++_generation;
    _menuSelection = null;
    if (!_portal.isShowing) return;
    if (SchedulerBinding.instance.schedulerPhase ==
        SchedulerPhase.persistentCallbacks) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && generation == _generation && _portal.isShowing) {
          _portal.hide();
        }
      });
    } else {
      _portal.hide();
    }
  }

  void _pointerDown(PointerDownEvent event) {
    _close();
    _secondaryPointer = null;
    _pointerStart = null;
    if (event.buttons == kSecondaryMouseButton) {
      _secondaryPointer = event.pointer;
      _pointerStart = event.position;
    }
  }

  void _pointerMove(PointerMoveEvent event) {
    final start = _pointerStart;
    if (event.pointer == _secondaryPointer &&
        start != null &&
        (event.position - start).distance > kTouchSlop) {
      _secondaryPointer = null;
      _pointerStart = null;
    }
  }

  void _pointerUp(PointerUpEvent event) {
    if (event.pointer != _secondaryPointer) return;
    _secondaryPointer = null;
    _pointerStart = null;
    final generation = ++_generation;
    final position = event.position;
    // The engine's TapGestureRecognizer may finish selection during this
    // pointer event; read the final selection after layout.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && generation == _generation) _show(position);
    });
    SchedulerBinding.instance.ensureVisualUpdate();
  }

  void _show(Offset globalPosition) {
    final state = widget.editorState;
    if (state.isDisposed) return;
    final selection = state.selection;
    if (selection == null) return;
    final nodes = state.getSelectedNodes();
    if (nodes.isEmpty || nodes.any((node) => node.delta == null)) return;
    // Keep the menu scoped to text selected by the native editor. This also
    // avoids opening on nested inputs or unrelated blocks.
    final rects = state.selectionRects();
    if (!rects.any((rect) => rect.inflate(10).contains(globalPosition))) {
      return;
    }

    final actions = <_MenuAction>[];
    final canEdit = widget.canEdit && state.editable;
    // The existing customContextMenuItems order is Copy, Paste,
    // Paste as plain text, Cut. Only Copy is allowed when read-only.
    const icons = [
      Icons.content_copy,
      Icons.content_paste,
      Icons.text_fields,
      Icons.content_cut,
    ];
    var index = 0;
    var groupIndex = 0;
    for (final group in widget.items) {
      for (final item in group) {
        final ordinal = index++;
        if ((!canEdit && ordinal != 0) ||
            !(item.isApplicable?.call(state) ?? true)) {
          continue;
        }
        actions.add(_MenuAction(
          item: item,
          icon: ordinal < icons.length ? icons[ordinal] : Icons.more_horiz,
          requiresEdit: ordinal != 0,
          group: groupIndex,
        ),);
      }
      groupIndex++;
    }
    if (actions.isEmpty) return;
    final overlay = Overlay.of(context, rootOverlay: true);
    final box = overlay.context.findRenderObject();
    if (box is! RenderBox || !box.attached || !box.hasSize) return;
    _anchor = box.globalToLocal(globalPosition);
    _menuSelection = selection;
    _actions = actions;
    _active = 0;
    _portal.show();
  }

  void _activate(int index) {
    if (!_open || index < 0 || index >= _actions.length) return;
    final state = widget.editorState;
    final selection = _menuSelection;
    final action = _actions[index];
    _close();
    // Never execute an action against stale selection or changed permissions.
    if (state.isDisposed || state.selection != selection ||
        (action.requiresEdit && (!widget.canEdit || !state.editable)) ||
        !(action.item.isApplicable?.call(state) ?? true)) {
      return;
    }
    action.item.onPressed(state);
  }

  KeyEventResult _handleKey(KeyEvent event) {
    if (!_open) return KeyEventResult.ignored;
    if (event is! KeyDownEvent && event is! KeyRepeatEvent) {
      return KeyEventResult.ignored;
    }
    final key = event.logicalKey;
    if (key == LogicalKeyboardKey.escape) {
      _close();
      return KeyEventResult.handled;
    }
    // Preserve native editor shortcuts, including customized copy/paste.
    final keyboard = HardwareKeyboard.instance;
    if (keyboard.isControlPressed || keyboard.isMetaPressed ||
        keyboard.isAltPressed || key == LogicalKeyboardKey.tab) {
      _close();
      return KeyEventResult.ignored;
    }
    if (key == LogicalKeyboardKey.arrowDown ||
        key == LogicalKeyboardKey.arrowUp ||
        key == LogicalKeyboardKey.home ||
        key == LogicalKeyboardKey.end) {
      setState(() {
        if (key == LogicalKeyboardKey.home) {
          _active = 0;
        } else if (key == LogicalKeyboardKey.end) {
          _active = _actions.length - 1;
        } else {
          final delta = key == LogicalKeyboardKey.arrowDown ? 1 : -1;
          _active = (_active + delta + _actions.length) % _actions.length;
        }
      });
      final generation = _generation;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || !_open || generation != _generation) return;
        final itemContext = _actions[_active].key.currentContext;
        if (itemContext != null) {
          Scrollable.ensureVisible(itemContext);
        }
      });
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.enter || key == LogicalKeyboardKey.space) {
      if (event is KeyDownEvent) _activate(_active);
      return KeyEventResult.handled;
    }
    _close();
    return KeyEventResult.ignored;
  }

  @override
  Widget build(BuildContext context) {
    return OverlayPortal.targetsRootOverlay(
      controller: _portal,
      overlayChildBuilder: (context) {
        final theme = AppFlowyTheme.of(context);
        return CustomSingleChildLayout(
          delegate: NotionContextMenuLayout(
            anchor: _anchor,
            direction: Directionality.of(context),
          ),
          child: TapRegion(
            onTapOutside: (_) => _close(),
            child: ExcludeFocus(
              // Keep native editor selection and keyboard focus intact.
              // Arrow/Enter/Escape are handled while the menu is visible.
              child: Material(
                type: MaterialType.transparency,
                child: AFMenu(
                  width: 240,
                  children: [
                    for (var i = 0; i < _actions.length; i++) ...[
                      if (i > 0 && _actions[i].group != _actions[i - 1].group)
                        Divider(
                          height: theme.spacing.m,
                          thickness: 1,
                          color: theme.borderColorScheme.primary,
                        ),
                      MouseRegion(
                        key: _actions[i].key,
                        onEnter: (_) {
                          if (_open) setState(() => _active = i);
                        },
                        child: AFMenuItem(
                          selected: _active == i,
                          leading: Icon(
                            _actions[i].icon,
                            size: 16,
                            color: theme.iconColorScheme.primary,
                          ),
                          title: Text(
                            _actions[i].item.name,
                            style: theme.textStyle.body.standard(
                              color: theme.textColorScheme.primary,
                            ),
                          ),
                          onTap: () => _activate(i),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        );
      },
      child: Listener(
        behavior: HitTestBehavior.translucent,
        onPointerDown: _pointerDown,
        onPointerMove: _pointerMove,
        onPointerUp: _pointerUp,
        onPointerCancel: (_) {
          _secondaryPointer = null;
          _pointerStart = null;
        },
        onPointerSignal: (_) => _close(),
        child: widget.child,
      ),
    );
  }
}

class _MenuAction {
  _MenuAction({
    required this.item,
    required this.icon,
    required this.requiresEdit,
    required this.group,
  });

  final ContextMenuItem item;
  final IconData icon;
  final bool requiresEdit;
  final int group;
  final key = GlobalKey();
}

/// Position the actual menu size in the root overlay's coordinate space.
/// Horizontal anchoring follows direction; bottom-edge menus flip upward.
class NotionContextMenuLayout extends SingleChildLayoutDelegate {
  const NotionContextMenuLayout({
    required this.anchor,
    required this.direction,
  });

  final Offset anchor;
  final TextDirection direction;
  static const double margin = 8;
  static const double gap = 4;

  @override
  BoxConstraints getConstraintsForChild(BoxConstraints constraints) =>
      BoxConstraints(
        maxWidth: math.min(240.0, math.max(0.0, constraints.maxWidth - 2 * margin)),
        maxHeight: math.max(0.0, constraints.maxHeight - 2 * margin),
      );

  @override
  Offset getPositionForChild(Size size, Size childSize) {
    final horizontal = direction == TextDirection.rtl
        ? anchor.dx - childSize.width - gap
        : anchor.dx + gap;
    final below = anchor.dy + gap;
    final vertical = below + childSize.height <= size.height - margin
        ? below
        : anchor.dy - childSize.height - gap;
    return Offset(
      horizontal.clamp(margin, math.max(margin, size.width - childSize.width - margin)).toDouble(),
      vertical.clamp(margin, math.max(margin, size.height - childSize.height - margin)).toDouble(),
    );
  }

  @override
  bool shouldRelayout(covariant NotionContextMenuLayout oldDelegate) =>
      oldDelegate.anchor != anchor || oldDelegate.direction != direction;
}
