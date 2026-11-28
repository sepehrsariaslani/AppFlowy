import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/workspace/presentation/home/home_sizes.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';

class FolderHeader extends StatefulWidget {
  const FolderHeader({
    super.key,
    required this.title,
    required this.expandButtonTooltip,
    required this.addButtonTooltip,
    required this.onPressed,
    required this.onAdded,
    required this.isExpanded,
  });

  final String title;
  final String expandButtonTooltip;
  final String addButtonTooltip;
  final VoidCallback onPressed;
  final VoidCallback onAdded;
  final bool isExpanded;

  @override
  State<FolderHeader> createState() => _FolderHeaderState();
}

class _FolderHeaderState extends State<FolderHeader> {
  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsetsDirectional.only(start: 4, end: 4),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: HomeSizes.workspaceSectionHeight),
        child: Row(
          children: [
            Expanded(
              child: Semantics(
                button: true,
                expanded: widget.isExpanded,
                child: FlowyTooltip(
                  message: widget.expandButtonTooltip,
                  child: FlowyButton(
                    onTap: widget.onPressed,
                    margin: const EdgeInsets.symmetric(horizontal: 2, vertical: 4),
                    radius: BorderRadius.circular(4),
                    text: Row(
                      children: [
                        Icon(
                          widget.isExpanded ? Icons.keyboard_arrow_down :
                              Directionality.of(context) == TextDirection.rtl
                                  ? Icons.keyboard_arrow_left
                                  : Icons.keyboard_arrow_right,
                          size: 16,
                          color: colors.onSurfaceVariant,
                        ),
                        const HSpace(4),
                        Expanded(
                          child: FlowyText(
                            widget.title,
                            lineHeight: 1.15,
                            fontSize: 12,
                            fontWeight: FontWeight.w500,
                            color: colors.onSurfaceVariant,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
            FlowyIconButton(
              width: 24,
              iconPadding: const EdgeInsets.all(4),
              tooltipText: widget.addButtonTooltip,
              icon: const FlowySvg(FlowySvgs.view_item_add_s),
              onPressed: widget.onAdded,
            ),
          ],
        ),
      ),
    );
  }
}
