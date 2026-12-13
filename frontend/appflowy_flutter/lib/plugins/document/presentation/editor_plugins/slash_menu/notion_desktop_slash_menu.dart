import 'dart:async';

import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/mobile/presentation/selection_menu/slash_search.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'notion_slash_menu_logic.dart';

/// Desktop slash menu for the pinned editor. Existing item handlers continue
/// to perform all block creation; the popup owns only input and navigation.
class NotionDesktopSlashMenu extends SelectionMenuService {
  NotionDesktopSlashMenu({
    required this.context,
    required this.editorState,
    required this.items,
    required this.hasSlash,
    required this.style,
  });

  final BuildContext context;
  final EditorState editorState;
  final List<SelectionMenuItem> items;
  final bool hasSlash;
  @override
  final SelectionMenuStyle style;

  OverlayEntry? _entry;
  Rect? _rect;
  bool _closed = false;
  bool _busy = false;
  String? _nodeId;
  int _start = 0;
  String _query = '';

  @override
  Offset get offset => _rect?.topLeft ?? Offset.zero;
  @override
  Alignment get alignment => Alignment.topLeft;
  @override
  (double?, double?, double?, double?) getPosition() =>
      (offset.dx, offset.dy, null, null);

  Node? _commandNode() {
    if (!context.mounted || editorState.isDisposed || !editorState.editable) {
      return null;
    }
    final selection = editorState.selection;
    if (selection == null || !selection.isCollapsed) return null;
    final node = editorState.getNodeAtPath(selection.start.path);
    final text = node?.delta?.toPlainText();
    if (node == null || node.id != _nodeId || text == null) return null;
    return isSlashCommandSpan(
      text: text,
      start: _start,
      end: selection.start.offset,
      query: _query,
      hasSlash: hasSlash,
    ) ? node : null;
  }

  @override
  Future<void> show() async {
    final menuContext = context;
    if (_closed || !menuContext.mounted || editorState.isDisposed) return;
    final selection = editorState.selection;
    if (selection == null || !selection.isCollapsed) return;
    _nodeId = editorState.getNodeAtPath(selection.start.path)?.id;
    _start = selection.start.offset - (hasSlash ? 1 : 0);
    if (_commandNode() == null) return;
    // The caret rect belongs to the new layout after slash insertion.
    await WidgetsBinding.instance.endOfFrame;
    if (_closed || !menuContext.mounted || _commandNode() == null) return;
    final overlay = Overlay.of(menuContext, rootOverlay: true);
    final overlayContext = overlay.context;
    if (!overlayContext.mounted) return;
    final overlayBox = overlayContext.findRenderObject();
    final box = editorState.renderBox;
    final rects = editorState.selectionRects();
    if (box == null || !box.attached || !box.hasSize ||
        overlayBox is! RenderBox || !overlayBox.hasSize ||
        rects.isEmpty) {
      return;
    }

    final origin = overlayBox.localToGlobal(Offset.zero);
    final editorRect = (box.localToGlobal(Offset.zero) - origin) & box.size;
    final visible = editorRect.intersect(Offset.zero & overlayBox.size);
    if (visible.width <= 8 || visible.height <= 8) return;
    final direction = Directionality.of(menuContext);
    final rect = slashPopupRect(
      visible.deflate(4),
      rects.first.shift(-origin),
      direction,
    );
    if (rect == null) return;
    _rect = rect;
    final captured = InheritedTheme.capture(
      from: menuContext,
      to: overlayContext,
    );
    _entry = OverlayEntry(
      builder: (context) => captured.wrap(
        Directionality(
          textDirection: direction,
          child: Stack(
            children: [
              Positioned.fill(
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: dismiss,
                ),
              ),
              Positioned(
                left: rect.left,
                top: rect.top,
                width: rect.width,
                child: ConstrainedBox(
                  constraints: BoxConstraints(maxHeight: rect.height),
                  child: _SlashList(menu: this),
                ),
              ),
            ],
          ),
        ),
      ),
    );
    overlay.insert(_entry!);
    keepEditorFocusNotifier.increase();
    editorState.service.keyboardService?.disable(showCursor: true);
    editorState.service.scrollService?.disable();
    editorState.selectionNotifier.addListener(_selectionChanged);
    editorState.editableNotifier.addListener(_selectionChanged);
  }

  void _selectionChanged() {
    if (!_busy && _commandNode() == null) dismiss();
  }

  @override
  void dismiss() {
    if (_closed) return;
    _closed = true;
    final entry = _entry;
    _entry = null;
    if (entry == null) return;
    if (!editorState.isDisposed) {
      editorState.selectionNotifier.removeListener(_selectionChanged);
      editorState.editableNotifier.removeListener(_selectionChanged);
      editorState.service.keyboardService?.enable();
      editorState.service.scrollService?.enable();
    }
    entry.remove();
    entry.dispose();
    keepEditorFocusNotifier.decrease();
    if (!editorState.isDisposed && context.mounted) {
      editorState.selection = editorState.selection;
    }
  }

  Future<void> replaceQuery(String next) async {
    if (_busy || _closed || next == _query) return;
    final node = _commandNode();
    if (node == null) {
      dismiss();
      return;
    }
    _busy = true;
    try {
      final transaction = editorState.transaction;
      final index = _start + (hasSlash ? 1 : 0);
      if (_query.isEmpty) {
        transaction.insertText(node, index, next);
      } else if (next.isEmpty) {
        transaction.deleteText(node, index, _query.length);
      } else {
        transaction.replaceText(node, index, _query.length, next);
      }
      _query = next;
      await editorState.apply(transaction);
    } finally {
      _busy = false;
      if (_commandNode() == null) dismiss();
    }
  }

  Future<void> choose(SelectionMenuItem item, BuildContext actionContext) async {
    if (_busy || _closed) return;
    final node = _commandNode();
    if (node == null) {
      dismiss();
      return;
    }
    _busy = true;
    try {
      final length = _query.length + (hasSlash ? 1 : 0);
      if (length > 0) {
        final transaction = editorState.transaction
          ..deleteText(node, _start, length);
        await editorState.apply(transaction);
      }
      if (_closed || editorState.isDisposed || !editorState.editable ||
          !actionContext.mounted) {
        return;
      }
      final selection = editorState.selection;
      if (selection == null || !selection.isCollapsed ||
          selection.start.offset != _start ||
          editorState.getNodeAtPath(selection.start.path)?.id != _nodeId) {
        return;
      }

      // The pinned item wraps its handler with automatic slash deletion.
      // We already removed the validated command span above. Temporarily
      // disable that wrapper and do not inherit callbacks from older menus.
      final oldSlash = item.deleteSlash;
      final oldKeywords = item.deleteKeywords;
      final oldSelected = item.onSelected;
      try {
        item.deleteSlash = false;
        item.deleteKeywords = false;
        item.onSelected = null;
        item.handler(editorState, this, actionContext);
      } finally {
        item.deleteSlash = oldSlash;
        item.deleteKeywords = oldKeywords;
        item.onSelected = oldSelected;
      }
    } finally {
      _busy = false;
      dismiss();
    }
  }

  Future<void> backspace() async {
    if (_busy || _closed) return;
    if (_query.isNotEmpty) {
      final length = String.fromCharCode(_query.runes.last).length;
      await replaceQuery(_query.substring(0, _query.length - length));
      return;
    }
    final node = _commandNode();
    if (node != null && hasSlash) {
      _busy = true;
      try {
        final transaction = editorState.transaction
          ..deleteText(node, _start, 1);
        await editorState.apply(transaction);
      } finally {
        _busy = false;
      }
    }
    dismiss();
  }
}

class _SlashList extends StatefulWidget {
  const _SlashList({required this.menu});
  final NotionDesktopSlashMenu menu;

  @override
  State<_SlashList> createState() => _SlashListState();
}

class _SlashListState extends State<_SlashList> {
  final _focus = FocusNode(debugLabel: 'notion_slash_menu');
  final _scroll = ScrollController();
  int _index = 0;
  final _rowKeys = <SelectionMenuItem, GlobalKey>{};

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && !menu._closed) _focus.requestFocus();
    });
  }

  NotionDesktopSlashMenu get menu => widget.menu;
  List<SelectionMenuItem> get results => menu.items.where(
        (item) => matchesSlashSearch(menu._query, item.allKeywords),
      ).toList(growable: false);

  @override
  void dispose() {
    _focus.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _move(int index) {
    final length = results.length;
    if (length == 0) return;
    setState(() => _index = index.clamp(0, length - 1).toInt());
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_scroll.hasClients) return;
      final items = results;
      if (_index >= items.length) return;
      final row = _rowKeys[items[_index]]?.currentContext;
      if (row != null) {
        Scrollable.ensureVisible(row, alignment: .5);
      }
    });
  }

  Future<void> _update(Future<void> Function() action) async {
    await action();
    if (mounted) setState(() => _index = 0);
    if (mounted && _scroll.hasClients) _scroll.jumpTo(0);
  }

  KeyEventResult _key(FocusNode node, KeyEvent event) {
    if (menu._closed || (event is! KeyDownEvent && event is! KeyRepeatEvent)) {
      return KeyEventResult.ignored;
    }
    final key = event.logicalKey;
    final items = results;
    if (key == LogicalKeyboardKey.escape) {
      menu.dismiss();
    } else if (key == LogicalKeyboardKey.arrowDown ||
        key == LogicalKeyboardKey.arrowUp || key == LogicalKeyboardKey.tab) {
      final previous = key == LogicalKeyboardKey.arrowUp ||
          (key == LogicalKeyboardKey.tab &&
              HardwareKeyboard.instance.isShiftPressed);
      _move(slashSelectionIndex(_index, items.length, previous ? -1 : 1));
    } else if (key == LogicalKeyboardKey.home) {
      _move(0);
    } else if (key == LogicalKeyboardKey.end) {
      _move(items.length - 1);
    } else if (key == LogicalKeyboardKey.enter ||
        key == LogicalKeyboardKey.numpadEnter) {
      if (items.isEmpty) {
        menu.dismiss();
      } else {
        unawaited(menu.choose(items[_index.clamp(0, items.length - 1).toInt()], context));
      }
    } else if (key == LogicalKeyboardKey.backspace) {
      unawaited(_update(menu.backspace));
    } else {
      final keyboard = HardwareKeyboard.instance;
      final text = event.character;
      if (keyboard.isControlPressed || keyboard.isMetaPressed ||
          keyboard.isAltPressed || text == null || text.isEmpty ||
          text.runes.any((rune) => rune < 32 || rune == 127)) {
        return KeyEventResult.ignored;
      }
      unawaited(_update(() => menu.replaceQuery(menu._query + text)));
    }
    return KeyEventResult.handled;
  }

  @override
  Widget build(BuildContext context) {
    final items = results;
    final style = menu.style;
    final theme = Theme.of(context);
    return Focus(
      autofocus: true,
      focusNode: _focus,
      onKeyEvent: _key,
      child: Material(
        color: style.selectionMenuBackgroundColor,
        elevation: 5,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(6),
          side: BorderSide(color: style.selectionMenuDividerColor),
        ),
        clipBehavior: Clip.antiAlias,
        child: items.isEmpty
            ? Padding(
                padding: const EdgeInsets.all(12),
                child: Text(
                  LocaleKeys.inlineActions_noResults.tr(),
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: style.selectionMenuUnselectedLabelColor,
                  ),
                ),
              )
            : SingleChildScrollView(
                controller: _scroll,
                padding: const EdgeInsets.all(4),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    for (var i = 0; i < items.length; i++)
                      Semantics(
                        key: _rowKeys.putIfAbsent(items[i], () => GlobalKey()),
                        button: true,
                        selected: _index == i,
                        child: InkWell(
                          borderRadius: BorderRadius.circular(4),
                          canRequestFocus: false,
                          onHover: (hover) {
                            if (hover && mounted) setState(() => _index = i);
                          },
                          onTap: () => unawaited(menu.choose(items[i], context)),
                          child: Ink(
                            decoration: BoxDecoration(
                              color: _index == i
                                  ? style.selectionMenuItemSelectedColor
                                  : Colors.transparent,
                              borderRadius: BorderRadius.circular(4),
                            ),
                            child: ConstrainedBox(
                              constraints: const BoxConstraints(minHeight: 36),
                              child: Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                child: Row(
                                  children: [
                                    SizedBox.square(
                                      dimension: 20,
                                      child: items[i].icon(menu.editorState, _index == i, style),
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: items[i].nameBuilder?.call(
                                        items[i].name, style, _index == i,
                                      ) ?? Text(
                                        items[i].name,
                                        style: theme.textTheme.bodyMedium?.copyWith(
                                          color: _index == i
                                              ? style.selectionMenuItemSelectedTextColor
                                              : style.selectionMenuItemTextColor,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
      ),
    );
  }
}
