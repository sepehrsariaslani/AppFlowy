import 'package:appflowy/workspace/presentation/home/menu/sidebar/space/space_icon.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';

@visibleForTesting
const Key mobileCreateNewPageButtonKey = Key('mobileCreateNewPageButtonKey');

class MobileSpaceHeader extends StatelessWidget {
  const MobileSpaceHeader({super.key, required this.space, required this.onPressed,
    required this.onAdded, required this.isExpanded, required this.onToggle,});
  final ViewPB space;
  final VoidCallback onPressed;
  final VoidCallback onAdded;
  final VoidCallback onToggle;
  final bool isExpanded;
  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(8, 4, 8, 4),
      child: Row(children: [
        IconButton(
          tooltip: (isExpanded ? 'notionUi.collapsePageTree' : 'notionUi.expandPageTree').tr(),
          onPressed: onToggle,
          icon: Icon(isExpanded ? Icons.keyboard_arrow_down :
              Directionality.of(context) == TextDirection.rtl
                ? Icons.keyboard_arrow_left : Icons.keyboard_arrow_right, size: 20,),
        ),
        Expanded(child: Material(
          color: colors.surfaceContainerLow,
          borderRadius: BorderRadius.circular(6),
          child: InkWell(
            onTap: onPressed,
            borderRadius: BorderRadius.circular(6),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 44),
              child: Padding(
                padding: const EdgeInsetsDirectional.fromSTEB(8, 4, 8, 4),
                child: Row(children: [
                  SpaceIcon(dimension: 24, space: space, svgSize: 14,
                    textDimension: 18, cornerRadius: 6,),
                  const SizedBox(width: 8),
                  Expanded(child: Text(space.name, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600),),),
                  const Icon(Icons.unfold_more, size: 18),
                ],),
              ),
            ),
          ),
        ),),
        IconButton(key: mobileCreateNewPageButtonKey,
          tooltip: 'notionUi.newPage'.tr(), onPressed: onAdded,
          icon: const Icon(Icons.add, size: 20),),
      ],),
    );
  }
}
