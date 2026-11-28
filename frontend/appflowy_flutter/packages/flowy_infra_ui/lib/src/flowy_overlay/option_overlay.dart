import 'package:flowy_infra_ui/flowy_infra_ui_web.dart';
import 'package:flutter/material.dart';
import 'package:flowy_infra_ui/style_widget/button.dart';

class OptionItem {
  const OptionItem(this.icon, this.title);

  final Icon? icon;
  final String title;
}

class OptionOverlay<T> extends StatelessWidget {
  const OptionOverlay({
    super.key,
    required this.items,
    this.onHover,
    this.onTap,
  });

  final List<T> items;
  final IndexedValueCallback<T>? onHover;
  final IndexedValueCallback<T>? onTap;

  static void showWithAnchor<T>(
    BuildContext context, {
    required List<T> items,
    required String identifier,
    required BuildContext anchorContext,
    IndexedValueCallback<T>? onHover,
    IndexedValueCallback<T>? onTap,
    AnchorDirection? anchorDirection,
    OverlapBehaviour? overlapBehaviour,
    FlowyOverlayDelegate? delegate,
  }) {
    FlowyOverlay.of(context).insertWithAnchor(
      widget: OptionOverlay(
        items: items,
        onHover: onHover,
        onTap: onTap,
      ),
      identifier: identifier,
      anchorContext: anchorContext,
      anchorDirection: anchorDirection,
      delegate: delegate,
      overlapBehaviour: overlapBehaviour,
    );
  }

  @override
  Widget build(BuildContext context) {
    return ListOverlay(
      itemBuilder: (context, index) {
        final item = items[index];
        return FlowyButton(
          text: _OptionListItem(item),
          expandText: false,
          mainAxisAlignment: MainAxisAlignment.start,
          margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
          onHover: onHover == null ? null : (hovering) {
            if (hovering) onHover!(item, index);
          },
          onTap: onTap == null ? null : () => onTap!(item, index),
        );
      },
      itemCount: items.length,
    );
  }
}

class _OptionListItem<T> extends StatelessWidget {
  const _OptionListItem(
    this.value, {
    super.key,
  });

  final T value;

  @override
  Widget build(BuildContext context) {
    final item = value;
    final style = Theme.of(context).textTheme.bodyMedium?.copyWith(fontSize: 13);
    if (item is String) return Text(item, style: style);
    if (item is OptionItem) {
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (item.icon != null) ...[item.icon!, const SizedBox(width: 8)],
          Text(item.title, style: style),
        ],
      );
    }
    throw UnimplementedError('The type $T is not supported by option list.');
  }
}
