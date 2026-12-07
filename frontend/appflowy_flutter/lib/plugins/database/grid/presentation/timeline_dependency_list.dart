import 'package:appflowy/plugins/database/application/row/task_dependency_graph.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

typedef TimelineDependency = ({String before, String after, bool conflict});

enum TimelineDependencyOrder { view, predecessor, successor }

final _namePieces = RegExp(r'[0-9]+|[^0-9]+');
final _nameDigits = RegExp(r'^[0-9]+$');
final _leadingZeroes = RegExp(r'^0+(?=[0-9])');
const _persianAlphabet = 'اآبپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی';

String _persianSortKey(String text) => String.fromCharCodes(text.runes.map((rune) {
      final index = _persianAlphabet.indexOf(String.fromCharCode(rune));
      return index == -1 ? rune : 0x0600 + index;
    }),);

int _compareNameParts(List<String> first, List<String> second) {
  for (var index = 0; index < first.length && index < second.length; index++) {
    final a = first[index];
    final b = second[index];
    int comparison;
    if (_nameDigits.hasMatch(a) && _nameDigits.hasMatch(b)) {
      final left = a.replaceFirst(_leadingZeroes, '');
      final right = b.replaceFirst(_leadingZeroes, '');
      comparison = left.length.compareTo(right.length);
      if (comparison == 0) {
        comparison = left.compareTo(right);
      }
    } else {
      comparison = _persianSortKey(a).compareTo(_persianSortKey(b));
    }
    if (comparison != 0) {
      return comparison;
    }
  }
  return first.length.compareTo(second.length);
}

/// The incoming list is already scoped to filtered rows and stays unchanged.
List<TimelineDependency> orderTimelineDependencies(
  List<TimelineDependency> entries,
  Map<String, String> titles,
  TimelineDependencyOrder order,
) {
  if (order == TimelineDependencyOrder.view) {
    return entries;
  }
  final decorated = [
    for (final (index, edge) in entries.indexed)
      (
        edge: edge,
        index: index,
        parts: _namePieces.allMatches(PersianSearch.normalize(
          titles[order == TimelineDependencyOrder.predecessor ? edge.before : edge.after] ?? '',
        ),).map((part) => part.group(0)!).toList(growable: false),
      ),
  ];
  decorated.sort((a, b) {
    if (a.parts.isEmpty != b.parts.isEmpty) {
      return a.parts.isEmpty ? 1 : -1;
    }
    final comparison = _compareNameParts(a.parts, b.parts);
    return comparison != 0 ? comparison : a.index.compareTo(b.index);
  });
  return decorated.map((entry) => entry.edge).toList(growable: false);
}

/// Projects only relations whose two endpoints are in the rendered window.
({List<TimelineDependency> pairs, bool limited}) timelineDependencies(
  TaskDependencyGraph? graph,
  Map<String, TaskScheduleDates> dates, {
  int limit = 200,
}) {
  final pairs = <TimelineDependency>[];
  if (graph == null || !graph.enabled) return (pairs: pairs, limited: false);
  for (final task in dates.entries) {
    for (final before in graph.before(task.key)) {
      final prerequisite = dates[before];
      if (prerequisite == null) continue;
      if (pairs.length == limit) return (pairs: pairs, limited: true);
      pairs.add(
        (
          before: before,
          after: task.key,
          conflict: TaskDependencyGraph.overlaps(
            task.value.start,
            prerequisite.end,
            timed: task.value.startTimed && prerequisite.endTimed,
          ),
        ),
      );
    }
  }
  return (pairs: pairs, limited: false);
}

class TimelineDependencyList extends StatefulWidget {
  const TimelineDependencyList({
    super.key,
    required this.pairs,
    required this.titles,
    required this.onOpen,
    required this.searchLabel,
    required this.emptyLabel,
    required this.untitledLabel,
    required this.conflictLabel,
    required this.onlyConflictsLabel,
    required this.noVisibleConflictsLabel,
    required this.noMatchingConflictsLabel,
    required this.beforeLabel,
    required this.afterLabel,
    required this.moreLabel,
    this.limitLabel,
    this.linkTypeLabel,
    this.schedule = const {},
    this.formatConflict,
    this.copyLabels,
    this.canCopy,
    this.orderLabels,
  });

  final List<TimelineDependency> pairs;
  final Map<String, String> titles;
  final ValueChanged<String> onOpen;
  final String searchLabel, emptyLabel, untitledLabel, conflictLabel, moreLabel;
  final String Function(String) beforeLabel, afterLabel;
  final String Function(int) onlyConflictsLabel;
  final String noVisibleConflictsLabel, noMatchingConflictsLabel;
  final String? limitLabel;
  final String? linkTypeLabel;
  final Map<String, TaskScheduleDates> schedule;
  final ({String action, String heading, String copied, String failed})? copyLabels;
  final Future<bool> Function()? canCopy;
  final ({String label, String view, String predecessor, String successor})? orderLabels;
  final String Function(DateTime beforeEnd, DateTime afterStart, bool timed)? formatConflict;

  @override
  State<TimelineDependencyList> createState() => _TimelineDependencyListState();
}

class _TimelineDependencyListState extends State<TimelineDependencyList> {
  static const _pageSize = 20;
  int _shown = _pageSize;
  List<String> _terms = const [];
  bool _onlyConflicts = false;
  TimelineDependencyOrder _order = TimelineDependencyOrder.view;
  bool _copying = false;
  int _copyRevision = 0;
  String? _copyStatus;

  @override
  void didUpdateWidget(covariant TimelineDependencyList oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!identical(oldWidget.pairs, widget.pairs) ||
        !identical(oldWidget.titles, widget.titles)) {
      _copyRevision++;
      _copyStatus = null;
    }
  }

  Future<void> _copyVisible(String text) async {
    final labels = widget.copyLabels;
    final canCopy = widget.canCopy;
    if (_copying || labels == null || canCopy == null) {
      return;
    }
    final revision = _copyRevision;
    setState(() {
      _copying = true;
      _copyStatus = null;
    });
    String? status;

    try {
      if (!await canCopy()) {
        status = labels.failed;
        return;
      }
      if (!mounted || revision != _copyRevision) {
        return;
      }
      await Clipboard.setData(ClipboardData(text: text));
      status = labels.copied;
    } catch (_) {
      status = labels.failed;
    } finally {
      if (mounted) {
        setState(() {
          _copying = false;
          _copyStatus = revision == _copyRevision ? status : null;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    String titleFor(String id) {
      final title = widget.titles[id]?.trim() ?? '';
      return title.isEmpty ? widget.untitledLabel : title;
    }

    final conflicts = widget.pairs.where((pair) => pair.conflict).toList(growable: false);
    final source = _onlyConflicts ? conflicts : widget.pairs;
    final filtered = _terms.isEmpty
        ? source
        : source.where((pair) {
            final before = PersianSearch.compact(titleFor(pair.before));
            final after = PersianSearch.compact(titleFor(pair.after));
            return _terms.every(
              (term) => before.contains(term) || after.contains(term),
            );
          }).toList(growable: false);

    final matches = orderTimelineDependencies(filtered, widget.titles, _order);
    final orderLabels = widget.orderLabels;

    Widget endpoint(String id, String Function(String) format) => TextButton(
          onPressed: () => widget.onOpen(id),
          child: Text(format(titleFor(id))),
        );

    final count = matches.length > _shown ? _shown : matches.length;
    final copyLabels = widget.copyLabels;
    String titleForCopy(String id) =>
        titleFor(id).replaceAll(RegExp(r'\s+'), ' ').trim();
    String buildCopyText(String heading) => [
          heading,
          for (final pair in matches.take(count))
            [
              widget.beforeLabel(titleForCopy(pair.before)),
              widget.afterLabel(titleForCopy(pair.after)),
              if (pair.conflict) widget.conflictLabel,
            ].join(' · '),
        ].join('\n');
    final emptyLabel = !_onlyConflicts
        ? widget.emptyLabel
        : conflicts.isEmpty
            ? widget.noVisibleConflictsLabel
            : widget.noMatchingConflictsLabel;
    return CustomScrollView(
      slivers: [
        SliverToBoxAdapter(
          child: Column(
            children: [
              TextField(
                decoration: InputDecoration(labelText: widget.searchLabel),
                inputFormatters: [LengthLimitingTextInputFormatter(120)],
                onChanged: (text) => setState(() {
                  final normalized = PersianSearch.normalize(text);
                  _terms = normalized.isEmpty ? const [] : normalized.split(' ');
                  _shown = _pageSize;
                  _copyRevision++;
                  _copyStatus = null;
                }),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(widget.onlyConflictsLabel(conflicts.length)),
                value: _onlyConflicts,
                onChanged: (value) => setState(() {
                  _onlyConflicts = value;
                  _shown = _pageSize;
                  _copyRevision++;
                  _copyStatus = null;
                }),
              ),
              if (orderLabels != null)
                InputDecorator(
                  decoration: InputDecoration(labelText: orderLabels.label),
                  child: DropdownButton<TimelineDependencyOrder>(
                    isExpanded: true,
                    value: _order,
                    items: [
                      for (final order in TimelineDependencyOrder.values)
                        DropdownMenuItem(
                          value: order,
                          child: Text(switch (order) {
                            TimelineDependencyOrder.view => orderLabels.view,
                            TimelineDependencyOrder.predecessor => orderLabels.predecessor,
                            TimelineDependencyOrder.successor => orderLabels.successor,
                          },),
                        ),
                    ],
                    onChanged: (order) {
                      if (order == null || order == _order) {
                        return;
                      }
                      setState(() {
                        _order = order;
                        _shown = _pageSize;
                        _copyRevision++;
                        _copyStatus = null;
                      });
                    },
                  ),
                ),
              if (widget.linkTypeLabel != null) Text(widget.linkTypeLabel!),
              if (widget.limitLabel != null) Text(widget.limitLabel!),
              if (copyLabels != null && widget.canCopy != null && count > 0)
                TextButton(
                  onPressed: _copying
                      ? null
                      : () => _copyVisible(buildCopyText(copyLabels.heading)),
                  child: Text(copyLabels.action),
                ),
              if (_copyStatus case final String text)
                Semantics(liveRegion: true, child: Text(text)),
              const SizedBox(height: 8),
            ],
          ),
        ),
        if (matches.isEmpty)
          SliverToBoxAdapter(
            child: Center(
              child: Semantics(liveRegion: true, child: Text(emptyLabel)),
            ),
          )
        else
          SliverList(
            delegate: SliverChildBuilderDelegate(
              (_, index) {
                if (index == count) {
                  return TextButton(
                    onPressed: () => setState(() {
                      _shown += _pageSize;
                      _copyRevision++;
                      _copyStatus = null;
                    }),
                    child: Text(widget.moreLabel),
                  );
                }
                final pair = matches[index];
                final before = widget.schedule[pair.before];
                final after = widget.schedule[pair.after];
                final evidence = pair.conflict && before != null && after != null
                    ? widget.formatConflict?.call(
                        before.end,
                        after.start,
                        before.endTimed && after.startTimed,
                      )
                    : null;
                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 6,
                        children: [
                          endpoint(pair.before, widget.beforeLabel),
                          endpoint(pair.after, widget.afterLabel),
                          if (pair.conflict) Text(widget.conflictLabel),
                        ],
                      ),
                      if (evidence != null)
                        Padding(
                          padding: const EdgeInsetsDirectional.only(start: 12),
                          child: Text(evidence, style: Theme.of(context).textTheme.bodySmall),
                        ),
                    ],
                  ),
                );
              },
              childCount: count + (count < matches.length ? 1 : 0),
            ),
          ),
      ],
    );
  }
}
