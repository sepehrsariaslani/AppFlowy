import 'package:appflowy/workspace/application/command_palette/search_metadata_filter.dart';
import 'package:appflowy/shared/date/localized_date_picker.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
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
      SearchEditedFilter.custom: 'notionUi.searchCustomDate',
    };
    final authorLabels = {
      SearchAuthorFilter.any: 'notionUi.searchAuthor',
      SearchAuthorFilter.createdByMe: 'notionUi.searchCreatedByMe',
      SearchAuthorFilter.editedByMe: 'notionUi.searchEditedByMe',
      SearchAuthorFilter.createdBy: 'notionUi.searchCreatedBy',
      SearchAuthorFilter.editedBy: 'notionUi.searchEditedBy',
    };
    final created = SearchMetadataFilter.authorIds(views.values, created: true);
    final edited = SearchMetadataFilter.authorIds(views.values, created: false);
    final authorChoices = {...authorLabels};
    if (accountId == null) {
      authorChoices.remove(SearchAuthorFilter.createdByMe);
      authorChoices.remove(SearchAuthorFilter.editedByMe);
    }
    if (created.isEmpty) authorChoices.remove(SearchAuthorFilter.createdBy);
    if (edited.isEmpty) authorChoices.remove(SearchAuthorFilter.editedBy);
    final range = value.dateRange;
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
            context, label: value.edited == SearchEditedFilter.custom && range != null
                ? '${formatAppFlowyDate(context, range.start)} – ${formatAppFlowyDate(context, range.end)}'
                : editLabels[value.edited]!.tr(),
            selected: value.edited != SearchEditedFilter.any, current: value.edited,
            choices: editLabels.map((key, label) => MapEntry(key, label.tr())),
            onSelected: (filter) async {
              if (filter != SearchEditedFilter.custom) {
                onChanged(value.withEdited(filter));
                return;
              }
              final now = DateTime.now();
              final start = await showAppFlowyDatePicker(context: context,
                initialDate: range?.start ?? now.subtract(const Duration(days: 7)),
                firstDate: DateTime(1970), lastDate: now);
              if (start == null || !context.mounted) return;
              final end = await showAppFlowyDatePicker(context: context,
                initialDate: range?.end ?? now, firstDate: start, lastDate: now);
              if (end == null || !context.mounted) return;
              onChanged(value.withDateRange(SearchDateRange(start, end)));
            },
          ),
          if (authorChoices.length > 1 || value.author != SearchAuthorFilter.any)
            _menu<SearchAuthorFilter>(
              context, label: value.authorId == null ? authorLabels[value.author]!.tr()
                  : '${authorLabels[value.author]!.tr()} · ${value.authorId}',
              selected: value.author != SearchAuthorFilter.any, current: value.author,
              choices: authorChoices.map((key, label) => MapEntry(key, label.tr())),
              onSelected: (filter) async {
                if (filter != SearchAuthorFilter.createdBy && filter != SearchAuthorFilter.editedBy) {
                  onChanged(value.withAuthor(filter));
                  return;
                }
                final id = await showDialog<String>(context: context,
                  builder: (_) => _AuthorPicker(ids: filter == SearchAuthorFilter.createdBy ? created : edited,
                    current: value.authorId, accountId: accountId));
                if (id != null && context.mounted) onChanged(value.withAuthor(filter, id: id));
              },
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

class _AuthorPicker extends StatefulWidget {
  const _AuthorPicker({required this.ids, this.current, this.accountId});
  final Set<String> ids;
  final String? current;
  final String? accountId;
  @override
  State<_AuthorPicker> createState() => _AuthorPickerState();
}

class _AuthorPickerState extends State<_AuthorPicker> {
  String _query = '';
  @override
  Widget build(BuildContext context) {
    final ids = widget.ids.where((id) => _query.isEmpty || PersianSearch.matches(id, _query)).toList()..sort();
    return AlertDialog(
      title: Text('notionUi.searchSelectAuthor'.tr()),
      content: SizedBox(width: 360, height: (MediaQuery.sizeOf(context).height * .45).clamp(120.0, 340.0).toDouble(),
        child: Column(children: [
          Text('notionUi.searchAuthorIdHint'.tr(), style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: 8),
          TextField(onChanged: (text) => setState(() => _query = text.trim()),
            decoration: InputDecoration(prefixIcon: const Icon(Icons.search),
              labelText: 'notionUi.searchAuthorId'.tr())),
          Expanded(child: ids.isEmpty ? Center(child: Text('notionUi.noFilteredResults'.tr()))
            : ListView.builder(itemCount: ids.length, itemBuilder: (context, index) {
              final id = ids[index];
              return ListTile(selected: id == widget.current,
                leading: const Icon(Icons.person_outline),
                title: Text(id == widget.accountId ? 'notionUi.searchMe'.tr() : 'notionUi.searchAuthorId'.tr()),
                subtitle: Text(id, textDirection: TextDirection.ltr),
                onTap: () => Navigator.of(context).pop(id));
            })),
        ])),
      actions: [TextButton(onPressed: () => Navigator.of(context).pop(), child: Text('notionUi.closeDialog'.tr()))],
    );
  }
}
