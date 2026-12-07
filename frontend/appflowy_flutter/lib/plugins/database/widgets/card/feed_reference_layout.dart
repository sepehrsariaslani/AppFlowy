import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

enum FeedReferenceLayout { table, board, agenda }

class FeedReferenceSection {
  const FeedReferenceSection(this.title, this.rowIndexes);
  final String title;
  final List<int> rowIndexes;
}

/// Renders read-only cards with no row mutation, editor or drag handles.
class FeedReferenceLayoutPreview extends StatelessWidget {
  const FeedReferenceLayoutPreview({
    super.key,
    required this.layout,
    required this.sections,
    required this.columns,
    required this.rows,
    this.limited = false,
  });

  final FeedReferenceLayout layout;
  final List<FeedReferenceSection> sections;
  final List<String> columns;
  final List<List<String>> rows;
  final bool limited;

  Widget _card(BuildContext context, int index) {
    final theme = Theme.of(context);
    if (index < 0 || index >= rows.length) return const SizedBox.shrink();
    final values = rows[index];
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: theme.colorScheme.surface,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: theme.dividerColor),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (values.isNotEmpty && columns.isNotEmpty)
            Text(
              values.first.isEmpty ? 'databaseFeed.referenceUntitledRow'.tr() : values.first,
              maxLines: 3,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.titleSmall,
            ),
          for (var i = 1; i < values.length && i < columns.length; i++)
            if (values[i].isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text('${columns[i]}: ${values[i]}',
                  maxLines: 3, overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodySmall,),
              ),
        ],
      ),
    );
  }

  Widget _section(BuildContext context, FeedReferenceSection section) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerHighest.withOpacity(0.45),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(section.title, maxLines: 2, overflow: TextOverflow.ellipsis,
          style: theme.textTheme.titleSmall,),
        for (final index in section.rowIndexes)
          Padding(padding: const EdgeInsets.only(top: 8), child: _card(context, index)),
      ],),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text((layout == FeedReferenceLayout.board
          ? 'databaseFeed.referenceBoardPreview'
          : 'databaseFeed.referenceAgendaPreview').tr(),
        style: Theme.of(context).textTheme.labelSmall,),
      const SizedBox(height: 8),
      if (layout == FeedReferenceLayout.board)
        SingleChildScrollView(scrollDirection: Axis.horizontal,
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (final section in sections)
              Padding(
                padding: const EdgeInsetsDirectional.only(end: 8),
                child: SizedBox(width: 220, child: _section(context, section)),
              ),
          ],),)
      else
        for (final section in sections)
          Padding(padding: const EdgeInsets.only(bottom: 8),
            child: _section(context, section),),
      if (limited) Text('databaseFeed.referenceGroupLimit'.tr()),
    ],);
  }
}
