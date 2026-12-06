import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

Widget relatedSubtablePreview(List<String> names) => RelatedSubtablePreview(
      names: names,
      title: 'grid.relation.subtableNames'.tr(),
      empty: 'grid.relation.subtableNamesUnavailable'.tr(),
      untitled: 'grid.row.titlePlaceholder'.tr(),
      more: 'grid.relation.showMoreRows'.tr(),
    );

/// An intentionally read-only title projection. The source relation owns all data.
class RelatedSubtablePreview extends StatefulWidget {
  const RelatedSubtablePreview({
    super.key,
    required this.names,
    required this.title,
    required this.empty,
    required this.untitled,
    required this.more,
  });

  final List<String> names;
  final String title, empty, untitled, more;

  @override
  State<RelatedSubtablePreview> createState() => _RelatedSubtablePreviewState();
}

class _RelatedSubtablePreviewState extends State<RelatedSubtablePreview> {
  static const pageSize = 20;
  int shown = pageSize;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return DecoratedBox(
      decoration: BoxDecoration(
        border: Border.all(color: theme.dividerColor),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Padding(
        padding: const EdgeInsetsDirectional.fromSTEB(12, 8, 12, 8),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(header: true, child: Text(widget.title, style: theme.textTheme.labelLarge)),
            if (widget.names.isEmpty) Text(widget.empty, style: theme.textTheme.bodySmall),
            ...widget.names.take(shown).map((name) => Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Text(name.trim().isEmpty ? widget.untitled : name, textAlign: TextAlign.start),
            )),
            if (widget.names.length > shown)
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: TextButton(onPressed: () => setState(() => shown += pageSize), child: Text(widget.more)),
              ),
          ],
        ),
      ),
    );
  }
}
