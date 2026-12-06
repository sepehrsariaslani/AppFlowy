import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

Widget relatedSubtablePreview(List<String> names) => RelatedSubtablePreview(
      names: names,
      title: 'grid.relation.subtableNames'.tr(),
      empty: 'grid.relation.subtableNamesUnavailable'.tr(),
      untitled: 'grid.row.titlePlaceholder'.tr(),
      more: 'grid.relation.showMoreRows'.tr(),
      search: 'grid.relation.subtableSearchNames'.tr(),
      noMatches: 'grid.relation.subtableNoMatches'.tr(),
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
    required this.search,
    required this.noMatches,
  });

  final List<String> names;
  final String title, empty, untitled, more, search, noMatches;

  @override
  State<RelatedSubtablePreview> createState() => _RelatedSubtablePreviewState();
}

class _RelatedSubtablePreviewState extends State<RelatedSubtablePreview> {
  static const pageSize = 20;
  int shown = pageSize;
  String query = '';

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final terms = PersianSearch.normalize(query).split(' ').where((part) => part.isNotEmpty).toList(growable: false);
    final visible = terms.isEmpty
        ? widget.names
        : widget.names.where((name) => terms.every((term) => PersianSearch.matches(name, term))).toList(growable: false);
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
            if (widget.names.length > 1 || query.isNotEmpty)
              TextField(
                decoration: InputDecoration(labelText: widget.search),
                inputFormatters: [LengthLimitingTextInputFormatter(100)],
                onChanged: (text) => setState(() {
                  query = text;
                  shown = pageSize;
                }),
              ),
            if (visible.isEmpty)
              Semantics(
                liveRegion: true,
                child: Text(widget.names.isEmpty ? widget.empty : widget.noMatches, style: theme.textTheme.bodySmall),
              ),
            ...visible.take(shown).map(
              (name) => Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Text(name.trim().isEmpty ? widget.untitled : name, textAlign: TextAlign.start),
              ),
            ),
            if (visible.length > shown)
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
