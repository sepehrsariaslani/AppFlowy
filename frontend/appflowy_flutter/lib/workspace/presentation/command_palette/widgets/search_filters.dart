import 'package:appflowy/workspace/application/command_palette/search_metadata_filter.dart';
import 'package:appflowy/shared/date/localized_date_picker.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:fixnum/fixnum.dart';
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
    required this.views, this.accountId,});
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
                  ? 'notionUi.searchAll' : 'notionUi.searchTitle').tr(),),
              selected: value.match == filter,
              onSelected: (_) => onChanged(value.withMatch(filter)),
            ),
          if (spaces.isNotEmpty || value.spaceId != null)
            _menu<String>(
              context, label: selectedSpace?.nameOrDefault ?? 'notionUi.searchSpace'.tr(),
              selected: value.spaceId != null, current: value.spaceId ?? '',
              choices: {'': 'notionUi.searchAllSpaces'.tr(),
                for (final space in spaces) space.id: space.nameOrDefault,},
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
                firstDate: DateTime(1970), lastDate: now,);
              if (start == null || !context.mounted) return;
              final end = await showAppFlowyDatePicker(context: context,
                initialDate: range?.end ?? now, firstDate: start, lastDate: now,);
              if (end == null || !context.mounted) return;
              onChanged(value.withDateRange(SearchDateRange(start, end)));
            },
          ),
          if (authorChoices.length > 1 || value.author != SearchAuthorFilter.any)
            _menu<SearchAuthorFilter>(
              context, label: value.authorId == null ? authorLabels[value.author]!.tr()
                  : '${authorLabels[value.author]!.tr()} · ${value.authorName ?? value.authorId}',
              selected: value.author != SearchAuthorFilter.any, current: value.author,
              choices: authorChoices.map((key, label) => MapEntry(key, label.tr())),
              onSelected: (filter) async {
                if (filter != SearchAuthorFilter.createdBy && filter != SearchAuthorFilter.editedBy) {
                  onChanged(value.withAuthor(filter));
                  return;
                }
                final selected = await showDialog<({String id, String? name})>(context: context,
                  builder: (_) => _AuthorPicker(ids: filter == SearchAuthorFilter.createdBy ? created : edited,
                    current: value.authorId, accountId: accountId,),);
                if (selected != null && context.mounted) onChanged(value.withAuthor(filter, id: selected.id, name: selected.name));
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
            child: Text(entry.value, maxLines: 2, overflow: TextOverflow.ellipsis),),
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
            style: TextStyle(color: selected ? colors.onSecondaryContainer : colors.onSurface),),),
          const SizedBox(width: 4),
          Icon(Icons.expand_more, size: 16, color: colors.onSurfaceVariant),
        ],),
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
  final _names = <String, String>{};
  final _attempted = <String>{};
  String? _workspaceId;
  String? _accountId;
  bool _loading = false;
  bool _canResolve = false;

  @override
  void initState() {
    super.initState();
    _initialize();
  }

  Future<bool> _sameScope() async {
    if (!mounted || _workspaceId == null || _accountId == null) return false;
    final workspace = await FolderEventGetCurrentWorkspaceSetting().send();
    final user = await UserEventGetUserProfile().send();
    return mounted && workspace.fold((value) => value.workspaceId == _workspaceId, (_) => false) &&
        user.fold((value) => value.id.toString() == _accountId &&
          value.workspaceType == WorkspaceTypePB.ServerW, (_) => false,);
  }

  Future<void> _initialize() async {
    final workspace = await FolderEventGetCurrentWorkspaceSetting().send();
    final user = await UserEventGetUserProfile().send();
    if (!mounted) return;
    _workspaceId = workspace.fold((value) => value.workspaceId, (_) => null);
    final profile = user.fold<UserProfilePB?>((value) => value, (_) => null);
    _accountId = profile?.id.toString();
    if (profile != null && widget.ids.contains(_accountId) && profile.name.trim().isNotEmpty) {
      _names[_accountId!] = profile.name.trim();
      _attempted.add(_accountId!);
    }
    _canResolve = profile?.workspaceType == WorkspaceTypePB.ServerW &&
        _workspaceId != null && _accountId != null &&
        (widget.accountId == null || widget.accountId == _accountId);
    setState(() {});
    if (_canResolve) await _loadMore();
  }

  Future<void> _loadMore() async {
    if (_loading || !_canResolve || !mounted) return;
    final ids = widget.ids.where((id) => !_attempted.contains(id)).take(24).toList();
    if (ids.isEmpty) return;
    setState(() => _loading = true);
    try {
      // Bounded batches; never resolve IDs outside the visible metadata set.
      for (var start = 0; start < ids.length; start += 6) {
        if (!await _sameScope()) {
          if (mounted) setState(() { _names.clear(); _canResolve = false; });
          return;
        }
        final batch = ids.skip(start).take(6);
        final resolved = await Future.wait(batch.map((id) async {
          try {
            final result = await UserEventGetMemberInfo(WorkspaceMemberIdPB(uid: Int64.parseInt(id))).send();
            final name = result.fold((member) => member.name.trim(), (_) => '');
            return (id: id, name: name);
          } catch (_) {
            return (id: id, name: '');
          }
        }),);
        if (!await _sameScope()) {
          if (mounted) setState(() { _names.clear(); _canResolve = false; });
          return;
        }
        setState(() {
          for (final item in resolved) {
            _attempted.add(item.id);
            if (item.name.isNotEmpty) _names[item.id] = item.name;
          }
        });
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ids = widget.ids.where((id) => _query.isEmpty ||
        PersianSearch.matches(id, _query) || PersianSearch.matches(_names[id] ?? '', _query),).toList()
      ..sort((a, b) => (_names[a] ?? a).compareTo(_names[b] ?? b));
    return AlertDialog(
      title: Text('notionUi.searchSelectAuthor'.tr()),
      content: SizedBox(width: 360, height: (MediaQuery.sizeOf(context).height * .45).clamp(120.0, 340.0).toDouble(),
        child: Column(children: [
          Text('notionUi.searchAuthorIdHint'.tr(), style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: 8),
          TextField(onChanged: (text) => setState(() => _query = text.trim()),
            decoration: InputDecoration(prefixIcon: const Icon(Icons.search),
              labelText: 'notionUi.searchAuthorNameOrId'.tr(),),),
          if (_loading) const LinearProgressIndicator(),
          Expanded(child: ids.isEmpty ? Center(child: Text('notionUi.noFilteredResults'.tr()))
            : ListView.builder(itemCount: ids.length, itemBuilder: (context, index) {
              final id = ids[index];
              final name = _names[id];
              return ListTile(selected: id == widget.current,
                leading: const Icon(Icons.person_outline),
                title: Text(name ?? (id == widget.accountId ? 'notionUi.searchMe'.tr() : 'notionUi.searchAuthorId'.tr())),
                subtitle: Text(id, textDirection: TextDirection.ltr),
                onTap: () => Navigator.of(context).pop((id: id, name: name)),);
            },),),
          if (_canResolve && _attempted.length < widget.ids.length)
            TextButton(onPressed: _loading ? null : _loadMore,
              child: Text('notionUi.searchLoadAuthorNames'.tr()),),
        ],),),
      actions: [TextButton(onPressed: () => Navigator.of(context).pop(), child: Text('notionUi.closeDialog'.tr()))],
    );
  }
}
