import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

Widget relatedSubtablePreview(
  List<String> names, {
  required bool loading,
  required bool failed,
  required bool incomplete,
  required VoidCallback onRetry,
}) =>
    RelatedSubtablePreview(
      names: names,
      loading: loading,
      failed: failed,
      incomplete: incomplete,
      onRetry: onRetry,
      loadingLabel: 'grid.relation.subtableLoadingRows'.tr(),
      failureLabel: 'grid.relation.subtableRowsLoadFailed'.tr(),
      incompleteLabel: 'grid.relation.subtableRowsIncomplete'.tr(),
      retryLabel: 'grid.relation.subtableRetryRows'.tr(),
      title: 'grid.relation.subtableNames'.tr(),
      empty: 'grid.relation.subtableNamesUnavailable'.tr(),
      untitled: 'grid.row.titlePlaceholder'.tr(),
      more: 'grid.relation.showMoreRows'.tr(),
      search: 'grid.relation.subtableSearchNames'.tr(),
      noMatches: 'grid.relation.subtableNoMatches'.tr(),
      clearSearch: 'grid.relation.subtableClearSearch'.tr(),
      describeCount: (displayed, loaded) => 'grid.relation.subtableLoadedCount'
          .tr(args: [displayed, loaded]),
      sortOriginal: 'grid.relation.subtableSortOriginal'.tr(),
      sortAscending: 'grid.relation.subtableSortAscending'.tr(),
      sortDescending: 'grid.relation.subtableSortDescending'.tr(),
    );

enum _RelatedTitleSort { original, ascending, descending }

final _titleTokens = RegExp(r'\d+|\D+');
final _leadingZeroes = RegExp('^0+');

int _compareTitleTokens(List<String> first, List<String> second) {
  for (var index = 0; index < first.length && index < second.length; index++) {
    final a = first[index];
    final b = second[index];
    if (a.codeUnitAt(0) >= 48 && a.codeUnitAt(0) <= 57 &&
        b.codeUnitAt(0) >= 48 && b.codeUnitAt(0) <= 57) {
      final left = a.replaceFirst(_leadingZeroes, '');
      final right = b.replaceFirst(_leadingZeroes, '');
      final lengthOrder = left.length.compareTo(right.length);
      if (lengthOrder != 0) return lengthOrder;
      final numericOrder = left.compareTo(right);
      if (numericOrder != 0) return numericOrder;
    } else {
      final textOrder = a.compareTo(b);
      if (textOrder != 0) return textOrder;
    }
  }
  return first.length.compareTo(second.length);
}

Iterable<String> _projectRelatedTitles(List<String> names, _RelatedTitleSort sort) {
  if (sort == _RelatedTitleSort.original) return names;
  final entries = [
    for (final (index, name) in names.indexed)
      (index: index, name: name,
        tokens: _titleTokens.allMatches(PersianSearch.normalize(name)).map((part) => part.group(0)!).toList(growable: false)),
  ];
  entries.sort((a, b) {
    if (a.tokens.isEmpty != b.tokens.isEmpty) return a.tokens.isEmpty ? 1 : -1;
    final value = _compareTitleTokens(a.tokens, b.tokens);
    if (value == 0) return a.index.compareTo(b.index);
    return sort == _RelatedTitleSort.ascending ? value : -value;
  });
  return entries.map((entry) => entry.name);
}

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
    required this.clearSearch,
    required this.describeCount,
    required this.sortOriginal,
    required this.sortAscending,
    required this.sortDescending,
    required this.loadingLabel,
    required this.failureLabel,
    required this.incompleteLabel,
    required this.retryLabel,
    this.loading = false,
    this.failed = false,
    this.incomplete = false,
    this.onRetry,
  });

  final List<String> names;
  final String title, empty, untitled, more, search, noMatches, clearSearch;
  final String Function(String displayed, String loaded) describeCount;
  final String sortOriginal, sortAscending, sortDescending;
  final String loadingLabel, failureLabel, incompleteLabel, retryLabel;
  final bool loading, failed, incomplete;
  final VoidCallback? onRetry;

  @override
  State<RelatedSubtablePreview> createState() => _RelatedSubtablePreviewState();
}

class _RelatedSubtablePreviewState extends State<RelatedSubtablePreview> {
  static const pageSize = 20;
  int shown = pageSize;
  String query = '';
  final _queryController = TextEditingController();
  _RelatedTitleSort sort = _RelatedTitleSort.original;

  @override
  void dispose() {
    _queryController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final showRows = !widget.loading && !widget.failed;
    final terms = PersianSearch.normalize(query).split(' ').where((part) => part.isNotEmpty).toList(growable: false);
    final visible = terms.isEmpty
        ? widget.names
        : widget.names.where((name) => terms.every((term) => PersianSearch.matches(name, term))).toList(growable: false);
    final projected = _projectRelatedTitles(visible, sort);
    final displayedCount = visible.length < shown ? visible.length : shown;
    final numbers = MaterialLocalizations.of(context);
    final sortLabel = switch (sort) {
      _RelatedTitleSort.original => widget.sortOriginal,
      _RelatedTitleSort.ascending => widget.sortAscending,
      _RelatedTitleSort.descending => widget.sortDescending,
    };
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
            if (widget.loading || widget.failed || widget.incomplete) ...[
              Semantics(
                liveRegion: true,
                child: Text(
                  widget.loading
                      ? widget.loadingLabel
                      : widget.failed ? widget.failureLabel : widget.incompleteLabel,
                  style: theme.textTheme.bodySmall,
                ),
              ),
              if (!widget.loading && (widget.failed || widget.incomplete) && widget.onRetry != null)
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: TextButton(onPressed: widget.onRetry, child: Text(widget.retryLabel)),
                ),
            ],
            if (showRows && (widget.names.length > 1 || query.isNotEmpty))
              TextField(
                controller: _queryController,
                decoration: InputDecoration(labelText: widget.search),
                inputFormatters: [LengthLimitingTextInputFormatter(100)],
                onChanged: (text) => setState(() {
                  query = text;
                  shown = pageSize;
                }),
              ),
            if (showRows && widget.names.isNotEmpty)
              Semantics(
                liveRegion: true,
                child: Text(
                  widget.describeCount(
                    numbers.formatDecimal(displayedCount),
                    numbers.formatDecimal(widget.names.length),
                  ),
                  style: theme.textTheme.bodySmall,
                ),
              ),
            if (showRows && query.isNotEmpty)
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: TextButton(
                  onPressed: () {
                    _queryController.clear();
                    setState(() {
                      query = '';
                      shown = pageSize;
                    });
                  },
                  child: Text(widget.clearSearch),
                ),
              ),
            if (showRows && widget.names.length > 1)
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: TextButton(
                  onPressed: () => setState(() {
                    sort = _RelatedTitleSort.values[(sort.index + 1) % _RelatedTitleSort.values.length];
                  }),
                  child: Text(sortLabel),
                ),
              ),
            if (showRows && visible.isEmpty && (!widget.incomplete || widget.names.isNotEmpty))
              Semantics(
                liveRegion: true,
                child: Text(widget.names.isEmpty ? widget.empty : widget.noMatches, style: theme.textTheme.bodySmall),
              ),
            if (showRows) ...projected.take(shown).map(
              (name) => Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Text(name.trim().isEmpty ? widget.untitled : name, textAlign: TextAlign.start),
              ),
            ),
            if (showRows && visible.length > shown)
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
