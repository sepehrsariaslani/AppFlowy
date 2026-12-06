import 'package:appflowy/plugins/database/application/row/task_dependency_graph.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

typedef TimelineDependency = ({String before, String after, bool conflict});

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
  });

  final List<TimelineDependency> pairs;
  final Map<String, String> titles;
  final ValueChanged<String> onOpen;
  final String searchLabel, emptyLabel, untitledLabel, conflictLabel, moreLabel;
  final String Function(String) beforeLabel, afterLabel;
  final String Function(int) onlyConflictsLabel;
  final String noVisibleConflictsLabel, noMatchingConflictsLabel;
  final String? limitLabel;

  @override
  State<TimelineDependencyList> createState() => _TimelineDependencyListState();
}

class _TimelineDependencyListState extends State<TimelineDependencyList> {
  static const _pageSize = 20;
  int _shown = _pageSize;
  List<String> _terms = const [];
  bool _onlyConflicts = false;

  @override
  Widget build(BuildContext context) {
    String titleFor(String id) {
      final title = widget.titles[id]?.trim() ?? '';
      return title.isEmpty ? widget.untitledLabel : title;
    }

    final conflicts = widget.pairs.where((pair) => pair.conflict).toList(growable: false);
    final source = _onlyConflicts ? conflicts : widget.pairs;
    final matches = _terms.isEmpty
        ? source
        : source.where((pair) {
            final before = PersianSearch.compact(titleFor(pair.before));
            final after = PersianSearch.compact(titleFor(pair.after));
            return _terms.every(
              (term) => before.contains(term) || after.contains(term),
            );
          }).toList(growable: false);

    Widget endpoint(String id, String Function(String) format) => TextButton(
          onPressed: () => widget.onOpen(id),
          child: Text(format(titleFor(id))),
        );

    final count = matches.length > _shown ? _shown : matches.length;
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
                }),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(widget.onlyConflictsLabel(conflicts.length)),
                value: _onlyConflicts,
                onChanged: (value) => setState(() {
                  _onlyConflicts = value;
                  _shown = _pageSize;
                }),
              ),
              if (widget.limitLabel != null) Text(widget.limitLabel!),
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
                    onPressed: () => setState(() => _shown += _pageSize),
                    child: Text(widget.moreLabel),
                  );
                }
                final pair = matches[index];
                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Wrap(
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 6,
                    children: [
                      endpoint(pair.before, widget.beforeLabel),
                      endpoint(pair.after, widget.afterLabel),
                      if (pair.conflict) Text(widget.conflictLabel),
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
