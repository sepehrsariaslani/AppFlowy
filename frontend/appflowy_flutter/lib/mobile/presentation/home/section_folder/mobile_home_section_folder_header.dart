import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';

@visibleForTesting
const Key mobileCreateNewPageButtonKey = Key('mobileCreateNewPageButtonKey');

class MobileSectionFolderHeader extends StatelessWidget {
  const MobileSectionFolderHeader({super.key, required this.title, required this.onPressed,
    required this.onAdded, required this.isExpanded,});
  final String title;
  final VoidCallback onPressed;
  final VoidCallback onAdded;
  final bool isExpanded;
  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 8),
      child: Row(children: [
        Expanded(child: InkWell(
          onTap: onPressed, borderRadius: BorderRadius.circular(6),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: Row(children: [
              const SizedBox(width: 8),
              Icon(isExpanded ? Icons.keyboard_arrow_down :
                Directionality.of(context) == TextDirection.rtl ? Icons.keyboard_arrow_left :
                Icons.keyboard_arrow_right, size: 20, color: colors.onSurfaceVariant,),
              const SizedBox(width: 8),
              Expanded(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis,
                style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13, color: colors.onSurfaceVariant),),),
            ],),
          ),
        ),),
        IconButton(key: mobileCreateNewPageButtonKey,
          tooltip: 'notionUi.newPage'.tr(), onPressed: onAdded,
          icon: const Icon(Icons.add, size: 20),),
      ],),
    );
  }
}
