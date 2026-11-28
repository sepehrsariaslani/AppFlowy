import 'package:appflowy/plugins/document/presentation/editor_plugins/mobile_toolbar_v3/aa_menu/_toolbar_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

class PopupMenu extends StatefulWidget {
  const PopupMenu({
    super.key,
    required this.onSelected,
    required this.itemLength,
    required this.menuBuilder,
    required this.builder,
  });

  final Widget Function(BuildContext context, Key key) builder;
  final int itemLength;
  final Widget Function(
    BuildContext context,
    List<GlobalKey> keys,
    int currentIndex,
  ) menuBuilder;
  final void Function(int index) onSelected;

  @override
  State<PopupMenu> createState() => _PopupMenuState();
}

class _PopupMenuState extends State<PopupMenu> {
  final key = GlobalKey();
  final indexNotifier = ValueNotifier(-1);
  late List<GlobalKey> itemKeys;

  OverlayEntry? popupMenuOverlayEntry;

  Rect? _rectFor(GlobalKey key) {
    final renderBox = key.currentContext?.findRenderObject();
    if (renderBox is! RenderBox || !renderBox.attached || !renderBox.hasSize) {
      return null;
    }
    return renderBox.localToGlobal(Offset.zero) & renderBox.size;
  }

  @override
  void initState() {
    super.initState();

    indexNotifier.value = widget.itemLength - 1;
    itemKeys = List.generate(
      widget.itemLength,
      (_) => GlobalKey(),
    );

    indexNotifier.addListener(HapticFeedback.mediumImpact);
  }

  @override
  void didUpdateWidget(covariant PopupMenu oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.itemLength != widget.itemLength) {
      // Overlay removal is safe during build; notifier updates are deferred.
      _removeEntry();
      itemKeys = List.generate(widget.itemLength, (_) => GlobalKey());
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && popupMenuOverlayEntry == null) indexNotifier.value = -1;
      });
    }
  }

  @override
  void dispose() {
    _removeEntry();
    indexNotifier.removeListener(HapticFeedback.mediumImpact);
    indexNotifier.dispose();

    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onLongPressStart: (details) {
        _showMenu(context);
      },
      onLongPressMoveUpdate: (details) {
        _updateSelection(details);
      },
      onLongPressCancel: () {
        _hideMenu();
      },
      onLongPressUp: () {
        final index = indexNotifier.value;
        final wasOpen = popupMenuOverlayEntry != null;
        _hideMenu();
        if (wasOpen && index >= 0 && index < widget.itemLength) {
          widget.onSelected(index);
        }
      },
      child: widget.builder(context, key),
    );
  }

  void _showMenu(BuildContext context) {
    final theme = ToolbarColorExtension.of(context);
    _hideMenu();
    if (widget.itemLength == 0 || _rectFor(key) == null) return;
    final direction = Directionality.of(context);

    indexNotifier.value = widget.itemLength - 1;
    popupMenuOverlayEntry ??= OverlayEntry(
      builder: (context) {
        final screenSize = MediaQuery.of(context).size;
        final rect = _rectFor(key);
        if (rect == null) return const SizedBox.shrink();
        final right = (screenSize.width - rect.right).clamp(0.0, screenSize.width).toDouble();
        final left = rect.left.clamp(0.0, screenSize.width).toDouble();
        final bottom = (screenSize.height - rect.top + 16).clamp(0.0, screenSize.height).toDouble();
        return Positioned(
          right: direction == TextDirection.ltr ? right : null,
          left: direction == TextDirection.rtl ? left : null,
          bottom: bottom,
          child: Directionality(
            textDirection: direction,
            child: ColoredBox(
            color: theme.toolbarMenuBackgroundColor,
            child: ValueListenableBuilder(
              valueListenable: indexNotifier,
              builder: (context, value, _) => widget.menuBuilder(
                context,
                itemKeys,
                value,
              ),
            ),
            ),
          ),
        );
      },
    );
    Overlay.of(context).insert(popupMenuOverlayEntry!);
  }

  void _hideMenu() {
    indexNotifier.value = -1;

    _removeEntry();
  }

  void _removeEntry() {
    final entry = popupMenuOverlayEntry;
    popupMenuOverlayEntry = null;
    if (entry != null) {
      entry.remove();
      entry.dispose();
    }
  }

  void _updateSelection(LongPressMoveUpdateDetails details) {
    if (popupMenuOverlayEntry == null) return;
    final dx = details.globalPosition.dx;
    // Hit-test actual item rectangles rather than assuming index order is LTR.
    for (var i = 0; i < itemKeys.length; i++) {
      final rect = _rectFor(itemKeys[i]);
      if (rect != null && rect.left <= dx && dx <= rect.right) {
        indexNotifier.value = i;
        return;
      }
    }
    indexNotifier.value = -1;
  }
}
