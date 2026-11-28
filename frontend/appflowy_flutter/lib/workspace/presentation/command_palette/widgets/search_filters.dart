import 'package:appflowy/workspace/application/command_palette/search_metadata_filter.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

export 'package:appflowy/workspace/application/command_palette/search_metadata_filter.dart';

/// Shared desktop/mobile filters. Menus are compact, wrap on narrow layouts,
/// and use the Material semantic colors in both themes.
class SearchFilters extends StatelessWidget {
  const SearchFilters({super.key, required this.value, required this.onChanged,
    required this.views, this.accountId});
  final SearchMetadataFilter value;
  final ValueChanged<SearchMetadataFilter> onChanged;
  final Map<String, ViewPB> views;
  final String? accountId;

  @override
  Widget build(BuildContext context) {
    final spaces = views.values.where((view) => view.isSpace).toList()
      ..sort((a, b) => a.nameOrDefault.compareTo(b.nameOrDefault));
    final selectedSpace = views[value.spaceId];
    final editLabels = {
      SearchEditedFilter.any: 'notionUi.searchEdited',
      SearchEditedFilter.today: 'notionUi.searchEditedToday',
      SearchEditedFilter.week: 'notionUi.searchEditedWeek',
      SearchEditedFilter.month: 'notionUi.searchEditedMonth',
    };
    final authorLabels = {
      SearchAuthorFilter.any: 'notionUi.searchAuthor',
      SearchAuthorFilter.createdByMe: 'notionUi.searchCreatedByMe',
      SearchAuthorFilter.editedByMe: 'notionUi.searchEditedByMe',
    };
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
              selected: value.match == filter,
              onSelected: (_) => onChanged(value.withMatch(filter)),
            ),
          if (spaces.isNotEmpty || value.spaceId != null)
            _menu<String>(
              context, label: selectedSpace?.nameOrDefault ?? 'notionUi.searchSpace'.tr(),
              selected: value.spaceId != null, current: value.spaceId ?? '',
              choices: {'': 'notionUi.searchAllSpaces'.tr(),
                for (final space in spaces) space.id: space.nameOrDefault},
              onSelected: (id) => onChanged(value.withSpace(id.isEmpty ? null : id)),
            ),
          _menu<SearchEditedFilter>(
            context, label: editLabels[value.edited]!.tr(),
            selected: value.edited != SearchEditedFilter.any, current: value.edited,
            choices: editLabels.map((key, label) => MapEntry(key, label.tr())),
            onSelected: (filter) => onChanged(value.withEdited(filter)),
          ),
          if (accountId != null || value.author != SearchAuthorFilter.any)
            _menu<SearchAuthorFilter>(
              context, label: authorLabels[value.author]!.tr(),
              selected: value.author != SearchAuthorFilter.any, current: value.author,
              choices: authorLabels.map((key, label) => MapEntry(key, label.tr())),
              onSelected: (filter) => onChanged(value.withAuthor(filter)),
            ),
          if (value.active)
            TextButton(
              onPressed: () => onChanged(const SearchMetadataFilter()),
              child: Text('notionUi.searchResetFilters'.tr()),
            ),
        ],
      ),
    );
  }

  Widget _menu<T>(BuildContext context, {
    required String label, required bool selected, required T current,
    required Map<T, String> choices, required ValueChanged<T> onSelected,
  }) {
    final colors = Theme.of(context).colorScheme;
    return PopupMenuButton<T>(
      tooltip: label,
      onSelected: onSelected,
      itemBuilder: (_) => [
        for (final entry in choices.entries)
          CheckedPopupMenuItem<T>(value: entry.key, checked: current == entry.key,
            child: Text(entry.value, maxLines: 2, overflow: TextOverflow.ellipsis)),
      ],
      child: Container(
        constraints: const BoxConstraints(minHeight: 36, maxWidth: 200),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: selected ? colors.secondaryContainer : colors.surface,
          border: Border.all(color: colors.outlineVariant),
          borderRadius: BorderRadius.circular(6),
        ),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis,
            style: TextStyle(color: selected ? colors.onSecondaryContainer : colors.onSurface))),
          const SizedBox(width: 4),
          Icon(Icons.expand_more, size: 16, color: colors.onSurfaceVariant),
        ]),
      ),
    );
  }
}
