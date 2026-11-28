import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

enum SearchMatchFilter { all, title }

/// Shared desktop/mobile filter using the application's semantic chip theme.
class SearchFilters extends StatelessWidget {
  const SearchFilters({super.key, required this.value, required this.onChanged});
  final SearchMatchFilter value;
  final ValueChanged<SearchMatchFilter> onChanged;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsetsDirectional.only(start: 8, end: 8, bottom: 8),
      child: Wrap(
        spacing: 6,
        runSpacing: 4,
        children: [
          for (final filter in SearchMatchFilter.values)
            ChoiceChip(
              label: Text((filter == SearchMatchFilter.all
                  ? 'notionUi.searchAll' : 'notionUi.searchTitle').tr()),
              selected: value == filter,
              onSelected: (_) => onChanged(filter),
            ),
        ],
      ),
    );
  }
}
