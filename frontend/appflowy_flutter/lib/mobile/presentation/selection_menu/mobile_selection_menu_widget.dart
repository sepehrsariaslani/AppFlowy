import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

import 'mobile_selection_menu_item.dart';
import 'mobile_selection_menu_item_widget.dart';
import 'slash_keyboard_service_interceptor.dart';
import 'slash_search.dart';

class MobileSelectionMenuWidget extends StatefulWidget {
  const MobileSelectionMenuWidget({
    super.key,
    required this.items,
    required this.itemCountFilter,
    required this.maxItemInRow,
    required this.menuService,
    required this.editorState,
    required this.onExit,
    required this.selectionMenuStyle,
    required this.deleteSlashByDefault,
    required this.singleColumn,
    required this.startOffset,
    required this.showAtTop,
    this.nameBuilder,
  });

  final List<SelectionMenuItem> items;
  final int itemCountFilter;
  final int maxItemInRow;

  final SelectionMenuService menuService;
  final EditorState editorState;

  final VoidCallback onExit;

  final MobileSelectionMenuStyle selectionMenuStyle;

  final bool deleteSlashByDefault;
  final bool singleColumn;
  final bool showAtTop;
  final int startOffset;

  final SelectionMenuItemNameBuilder? nameBuilder;

  @override
  State<MobileSelectionMenuWidget> createState() =>
      _MobileSelectionMenuWidgetState();
}

class _MobileSelectionMenuWidgetState extends State<MobileSelectionMenuWidget> {
  final _focusNode = FocusNode(debugLabel: 'popup_list_widget');

  List<SelectionMenuItem> _showingItems = [];

  String? _initialNodeId;

  EditorState get editorState => widget.editorState;

  SelectionMenuService get menuService => widget.menuService;

  String _keyword = '';

  String get keyword => _keyword;

  int selectedIndex = 0;

  late AppFlowyKeyboardServiceInterceptor keyboardInterceptor;

  List<SelectionMenuItem> get filterItems {
    final List<SelectionMenuItem> items = [];
    for (final item in widget.items) {
      if (item is MobileSelectionMenuItem) {
        for (final childItem in item.children) {
          items.add(childItem);
        }
      } else {
        items.add(item);
      }
    }
    return items;
  }

  set keyword(String newKeyword) {
    _keyword = newKeyword;

    final query = normalizeSlashSearch(newKeyword);
    _showingItems = query.isEmpty
        ? buildInitialItems()
        : filterItems
            .where(
              (item) => matchesSlashSearch(
                query,
                [item.name, ...item.allKeywords],
              ),
            )
            .toList(growable: false);
    refreshSelectedIndex();
  }

  @override
  void initState() {
    super.initState();
    _showingItems = buildInitialItems();
    final selection = editorState.selection;
    _initialNodeId = selection == null
        ? null
        : editorState.getNodeAtPath(selection.start.path)?.id;

    keepEditorFocusNotifier.increase();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _focusNode.requestFocus();
    });

    keyboardInterceptor = SlashKeyboardServiceInterceptor(
      onDelete: () async {
        if (!mounted) return false;
        final hasItemsChanged = !isInitialItems();
        if (keyword.isEmpty && hasItemsChanged) {
          _showingItems = buildInitialItems();
          refreshSelectedIndex();
          return true;
        }
        return false;
      },
      onEnter: () {
        if (!mounted) return false;
        if (_showingItems.isEmpty ||
            selectedIndex < 0 ||
            selectedIndex >= _showingItems.length) {
          widget.onExit();
          return false;
        }
        final selection = editorState.selection;
        if (selection == null ||
            !selection.isCollapsed ||
            _initialNodeId == null ||
            editorState.getNodeAtPath(selection.start.path)?.id !=
                _initialNodeId) {
          widget.onExit();
          return false;
        }
        final item = _showingItems[selectedIndex];
        if (item is MobileSelectionMenuItem) {
          selectedIndex = 0;
          item.onSelected?.call();
        } else {
          item.handler(
            editorState,
            menuService,
            context,
          );
        }
        return true;
      },
    );
    editorState.service.keyboardService
        ?.registerInterceptor(keyboardInterceptor);
    editorState.selectionNotifier.addListener(onSelectionChanged);
  }

  @override
  void dispose() {
    editorState.service.keyboardService
        ?.unregisterInterceptor(keyboardInterceptor);
    editorState.selectionNotifier.removeListener(onSelectionChanged);
    _focusNode.dispose();
    keepEditorFocusNotifier.decrease();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 192,
      child: Align(
        alignment: widget.showAtTop
            ? AlignmentDirectional.bottomStart
            : AlignmentDirectional.topStart,
        widthFactor: 1,
        child: Focus(
            focusNode: _focusNode,
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: widget.selectionMenuStyle.selectionMenuBackgroundColor,
                boxShadow: [
                  BoxShadow(
                    blurRadius: 5,
                    spreadRadius: 1,
                    color: Colors.black.withValues(alpha: 0.1),
                  ),
                ],
                borderRadius: BorderRadius.circular(6.0),
                border: Border.all(color: widget.selectionMenuStyle.selectionMenuDividerColor),
              ),
              child: _showingItems.isEmpty
                  ? _buildNoResultsWidget(context)
                  : _buildResultsWidget(
                      context,
                      _showingItems,
                      widget.itemCountFilter,
                    ),
            ),
        ),
      ),
    );
  }

  void onSelectionChanged() {
    final selection = editorState.selection;
    if (selection == null) {
      widget.onExit();
      return;
    }
    if (!selection.isCollapsed) {
      widget.onExit();
      return;
    }
    final startOffset = widget.startOffset;
    final endOffset = selection.end.offset;
    if (endOffset < startOffset) {
      widget.onExit();
      return;
    }
    final node = editorState.getNodeAtPath(selection.start.path);
    if (_initialNodeId == null || node?.id != _initialNodeId) {
      widget.onExit();
      return;
    }
    final text = node?.delta?.toPlainText() ?? '';
    if (startOffset < 0 || endOffset > text.length) {
      widget.onExit();
      return;
    }
    final search = text.substring(startOffset, endOffset);
    keyword = search;
  }

  Widget _buildResultsWidget(
    BuildContext buildContext,
    List<SelectionMenuItem> items,
    int itemCountFilter,
  ) {
    if (widget.singleColumn) {
      final List<Widget> itemWidgets = [];
      for (var i = 0; i < items.length; i++) {
        final item = items[i];
        itemWidgets.add(
          GestureDetector(
            onTapDown: (e) {
              setState(() {
                selectedIndex = i;
              });
            },
            child: MobileSelectionMenuItemWidget(
              item: item,
              isSelected: i == selectedIndex,
              editorState: editorState,
              menuService: menuService,
              selectionMenuStyle: widget.selectionMenuStyle,
              onTap: () {
                if (item is MobileSelectionMenuItem) refreshSelectedIndex();
              },
            ),
          ),
        );
      }
      return ConstrainedBox(
        constraints: const BoxConstraints(
          maxHeight: 192,
          minWidth: 240,
          maxWidth: 240,
        ),
        child: ListView(
          shrinkWrap: true,
          padding: EdgeInsets.zero,
          children: itemWidgets,
        ),
      );
    } else {
      final List<Widget> columns = [];
      List<Widget> itemWidgets = [];
      // apply item count filter
      if (itemCountFilter > 0) {
        items = items.take(itemCountFilter).toList();
      }

      for (var i = 0; i < items.length; i++) {
        final item = items[i];
        if (i != 0 && i % (widget.maxItemInRow) == 0) {
          columns.add(
            SizedBox(
              width: 240,
              child: ListView(
                shrinkWrap: true,
                padding: EdgeInsets.zero,
                children: itemWidgets,
              ),
            ),
          );
          itemWidgets = [];
        }
        itemWidgets.add(
          MobileSelectionMenuItemWidget(
            item: item,
            isSelected: false,
            editorState: editorState,
            menuService: menuService,
            selectionMenuStyle: widget.selectionMenuStyle,
            onTap: () {
              if (item is MobileSelectionMenuItem) refreshSelectedIndex();
            },
          ),
        );
      }
      if (itemWidgets.isNotEmpty) {
        columns.add(
          SizedBox(
            width: 240,
            child: ListView(
              shrinkWrap: true,
              padding: EdgeInsets.zero,
              children: itemWidgets,
            ),
          ),
        );
        itemWidgets = [];
      }
      return Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: columns,
      );
    }
  }

  void refreshSelectedIndex() {
    if (!mounted) return;
    setState(() {
      selectedIndex = 0;
    });
  }

  Widget _buildNoResultsWidget(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: widget.selectionMenuStyle.selectionMenuBackgroundColor,
        boxShadow: [
          BoxShadow(
            blurRadius: 5,
            spreadRadius: 1,
            color: Colors.black.withValues(alpha: 0.1),
          ),
        ],
        borderRadius: BorderRadius.circular(6.0),
      ),
      child: SizedBox(
        width: 240,
        height: 48,
        child: Padding(
          padding: const EdgeInsets.all(6.0),
          child: Material(
            color: Colors.transparent,
            child: Center(
              child: Text(
                LocaleKeys.inlineActions_noResults.tr(),
                style: TextStyle(
                  fontSize: 13.0,
                  color: theme.textColorScheme.primary,
                ),
                textAlign: TextAlign.center,
              ),
            ),
          ),
        ),
      ),
    );
  }

  List<SelectionMenuItem> buildInitialItems() {
    final List<SelectionMenuItem> items = [];
    for (final item in widget.items) {
      if (item is MobileSelectionMenuItem) {
        item.onSelected = () {
          if (mounted) {
            setState(() {
              _showingItems = item.children
                  .map((e) => e..onSelected = widget.onExit)
                  .toList();
            });
          }
        };
      }
      items.add(item);
    }
    return items;
  }

  bool isInitialItems() {
    if (_showingItems.length != widget.items.length) return false;
    int i = 0;
    for (final item in _showingItems) {
      final widgetItem = widget.items[i];
      if (widgetItem.name != item.name) return false;
      i++;
    }
    return true;
  }
}
