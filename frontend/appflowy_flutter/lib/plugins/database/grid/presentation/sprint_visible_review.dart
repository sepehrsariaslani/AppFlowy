import 'package:appflowy/plugins/database/application/row/sprint_plan.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shamsi_date/shamsi_date.dart';

/// A search reset must not clear the surrounding sprint review filters.
class SprintReviewSearchField extends StatefulWidget {
  const SprintReviewSearchField({
    super.key,
    required this.query,
    required this.label,
    required this.clearLabel,
    required this.onChanged,
    this.resetReviewLabel,
    this.onResetReview,
  });

  final String query, label, clearLabel;
  final ValueChanged<String> onChanged;
  final String? resetReviewLabel;
  final VoidCallback? onResetReview;

  @override
  State<SprintReviewSearchField> createState() => _SprintReviewSearchFieldState();
}

class _SprintReviewSearchFieldState extends State<SprintReviewSearchField> {
  late final _controller = TextEditingController(text: widget.query);
  final _inputFocus = FocusNode();

  @override
  void didUpdateWidget(covariant SprintReviewSearchField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.query != _controller.text || widget.label != oldWidget.label) {
      _controller.value = TextEditingValue(
        text: widget.query,
        selection: TextSelection.collapsed(offset: widget.query.length),
      );
    }
  }

  void _clear() {
    if (_controller.text.isEmpty) return;
    _controller.clear();
    widget.onChanged('');
    _inputFocus.requestFocus();
  }

  KeyEventResult _handleKey(FocusNode _, KeyEvent event) {
    if (event is! KeyDownEvent ||
        event.logicalKey != LogicalKeyboardKey.escape ||
        _controller.text.isEmpty) {
      return KeyEventResult.ignored;
    }
    final composing = _controller.value.composing;
    if (composing.isValid && !composing.isCollapsed) {
      return KeyEventResult.ignored;
    }
    _clear();
    return KeyEventResult.handled;
  }

  @override
  void dispose() {
    _controller.dispose();
    _inputFocus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Focus(
        canRequestFocus: false,
        onKeyEvent: _handleKey,
        child: TextField(
          controller: _controller,
          focusNode: _inputFocus,
          onChanged: widget.onChanged,
          decoration: InputDecoration(
            prefixIcon: const Icon(Icons.search),
            labelText: widget.label,
            icon: widget.onResetReview != null
                ? IconButton(
                    tooltip: widget.resetReviewLabel,
                    onPressed: () {
                      widget.onResetReview?.call();
                      _inputFocus.requestFocus();
                    },
                    icon: const Icon(Icons.restart_alt),
                  )
                : null,
            suffixIcon: widget.query.isNotEmpty
                ? IconButton(
                    tooltip: widget.clearLabel,
                    onPressed: _clear,
                    icon: const Icon(Icons.clear),
                  )
                : null,
          ),
        ),
      );
}

/// Formats a civil date, not an instant that can shift in the local zone.
String? formatSprintReviewDay(String iso, {required bool persian}) {
  if (!RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(iso)) return null;
  final date = DateTime.tryParse('${iso}T00:00:00Z');
  if (date == null || !date.toIso8601String().startsWith('${iso}T')) return null;
  if (!persian) return iso;
  try {
    final jalali = Jalali.fromDateTime(date);
    final raw = '${jalali.year}/${jalali.month.toString().padLeft(2, '0')}/'
        '${jalali.day.toString().padLeft(2, '0')}';
    return raw.replaceAllMapped(
      RegExp('[0-9]'),
      (match) => '۰۱۲۳۴۵۶۷۸۹'[int.parse(match.group(0)!)],
    );
  } catch (_) {
    return null;
  }
}

String? _formatPeriod(Sprint sprint, bool persian) {
  final start = formatSprintReviewDay(sprint.start, persian: persian);
  final end = formatSprintReviewDay(sprint.end, persian: persian);
  if (start == null || end == null) return null;
  return start == end ? start : '$start – $end';
}

enum SprintReviewScope { all, planning, active, planned, closed, backlog }
enum SprintReviewOrder {
  view,
  startNew,
  startOld,
  nameAscending,
  nameDescending,
  taskAscending,
  taskDescending,
}

typedef _ReviewTask = ({
  String id,
  String title,
  String? start,
  List<String>? nameKey,
  List<String>? taskKey,
  int index,
});
enum SprintCloseOutcome { all, finished, unfinished, unknown }

typedef SprintCloseCounts = ({int finished, int unfinished, int unknown});

bool sprintCloseOutcomeIncludes(Sprint? sprint, String rowId, SprintCloseOutcome outcome) {
  if (outcome == SprintCloseOutcome.all) return true;
  if (sprint == null || sprint.phase != SprintPhase.closed) return false;
  final result = sprintCompletionAtClose(sprint, rowId);
  return switch (outcome) {
    SprintCloseOutcome.all => true,
    SprintCloseOutcome.finished => result == true,
    SprintCloseOutcome.unfinished => result == false,
    SprintCloseOutcome.unknown => result == null,
  };
}

/// Select the same planning periods as Web, before filtering any rows.
Set<String> _planningSprintIds(SprintPlan plan) {
  final ids = <String>{};
  Sprint? next;
  Sprint? last;
  for (final sprint in plan.sprints) {
    if (sprint.phase == SprintPhase.active) {
      ids.add(sprint.id);
    }
    if (sprint.phase == SprintPhase.planned &&
        (next == null || sprint.start.compareTo(next.start) < 0)) {
      next = sprint;
    }
    if (sprint.phase == SprintPhase.closed &&
        (last == null || sprint.end.compareTo(last.end) > 0)) {
      last = sprint;
    }
  }
  if (next != null) {
    ids.add(next.id);
  }
  if (last != null) {
    ids.add(last.id);
  }
  return ids;
}

bool sprintReviewIncludes(
  SprintPlan plan,
  String id,
  SprintReviewScope scope, {
  Set<String>? planningIds,
}) =>
    switch (scope) {
      SprintReviewScope.all => true,
      SprintReviewScope.planning =>
        !plan.assignments.containsKey(id) ||
            (planningIds ?? _planningSprintIds(plan)).contains(plan.assignments[id]),
      SprintReviewScope.active => plan.active != null && plan.assignments[id] == plan.active?.id,
      SprintReviewScope.planned =>
        plan.find(plan.assignments[id])?.phase == SprintPhase.planned,
      SprintReviewScope.closed =>
        plan.find(plan.assignments[id])?.phase == SprintPhase.closed,
      SprintReviewScope.backlog => !plan.assignments.containsKey(id),
    };

/// Counts only the current view membership, independently of review search.
Map<SprintReviewScope, int> countSprintReviewRows(
  SprintPlan plan,
  Set<String> visibleIds,
) {
  final counts = {for (final scope in SprintReviewScope.values) scope: 0};
  final phases = {for (final sprint in plan.sprints) sprint.id: sprint.phase};
  final planningIds = _planningSprintIds(plan);

  for (final id in visibleIds) {
    final assigned = plan.assignments[id];
    if (assigned == null || planningIds.contains(assigned)) {
      counts[SprintReviewScope.planning] = counts[SprintReviewScope.planning]! + 1;
    }
    final scope = assigned == null ? SprintReviewScope.backlog : switch (phases[assigned]) {
      SprintPhase.active => SprintReviewScope.active,
      SprintPhase.planned => SprintReviewScope.planned,
      SprintPhase.closed => SprintReviewScope.closed,
      null => null,
    };

    if (scope != null) {
      counts[scope] = counts[scope]! + 1;
    }
  }
  counts[SprintReviewScope.all] = visibleIds.length;
  return counts;
}

/// A read-only projection of the rows already available in the current view.
/// Sprint assignments never supply additional rows or trigger title reads here.
class SprintVisibleReview extends StatelessWidget {
  const SprintVisibleReview({
    super.key,
    required this.plan,
    required this.visibleIds,
    required this.titles,
    required this.query,
    required this.backlogLabel,
    required this.untitledLabel,
    required this.emptyLabel,
    required this.noMatchLabel,
    this.searchBySprintName = false,
    this.scope = SprintReviewScope.all,
    this.order = SprintReviewOrder.view,
    this.scopeEmptyLabel,
    this.outcome = SprintCloseOutcome.all,
    this.outcomeEmptyLabel,
    this.noSprintMatchLabel,
    this.formatSearchCounts,
    this.closedResultLabels,
    this.formatCloseCounts,
    this.persianCalendar = false,
    this.onOpen,
    this.copyLabels,
    this.planningLabels,
    this.formatCopyGroup,
  });

  final SprintPlan plan;
  final Set<String> visibleIds;
  final Map<String, String> titles;
  final String query;
  final String backlogLabel, untitledLabel, emptyLabel, noMatchLabel;
  final bool searchBySprintName;
  final SprintReviewScope scope;
  final SprintReviewOrder order;
  final String? scopeEmptyLabel;
  final SprintCloseOutcome outcome;
  final String? outcomeEmptyLabel;
  final String? noSprintMatchLabel;
  final String Function(int sprints, int tasks)? formatSearchCounts;
  final ({String done, String unfinished, String unknown})? closedResultLabels;
  final String Function(SprintCloseCounts)? formatCloseCounts;
  final bool persianCalendar;
  final ValueChanged<String>? onOpen;
  final ({String action, String heading, String success, String failure})? copyLabels;
  final ({String next, String lastClosed})? planningLabels;
  final String Function(Sprint? sprint, int count, String? planningLabel)? formatCopyGroup;

  String? _planningLabel(Sprint? sprint) {
    if (scope != SprintReviewScope.planning) return null;
    return switch (sprint?.phase) {
      SprintPhase.planned => planningLabels?.next,
      SprintPhase.closed => planningLabels?.lastClosed,
      _ => null,
    };
  }

  Future<void> _copyReview(BuildContext context, List<_ReviewTask> rows) async {
    final labels = copyLabels;
    final format = formatCopyGroup;
    if (labels == null || format == null || rows.isEmpty) return;

    final rowsBySprint = <String?, List<String>>{};
    for (final row in rows) {
      final id = plan.assignments[row.id];
      (rowsBySprint[id] ??= []).add(row.id);
    }
    final lines = [labels.heading];
    final closeFormatter = formatCloseCounts;
    for (final entry in rowsBySprint.entries) {
      final sprint = plan.find(entry.key);
      final parts = [format(sprint, entry.value.length, _planningLabel(sprint))];
      final period = sprint == null ? null : _formatPeriod(sprint, persianCalendar);
      if (period != null) {
        parts.add(period);
      }
      if (sprint?.phase == SprintPhase.closed && closeFormatter != null) {
        var finished = 0;
        var unfinished = 0;
        var unknown = 0;
        for (final rowId in entry.value) {
          switch (sprintCompletionAtClose(sprint, rowId)) {
            case true:
              finished++;
            case false:
              unfinished++;
            case null:
              unknown++;
          }
        }
        parts.add(
          closeFormatter(
            (finished: finished, unfinished: unfinished, unknown: unknown),
          ),
        );
      }
      lines.add(parts.join(' · '));
    }
    final text = lines.join('\n');
    String message;
    try {
      await Clipboard.setData(ClipboardData(text: text));
      message = labels.success;
    } catch (_) {
      message = labels.failure;
    }
    if (context.mounted) {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(
        SnackBar(content: Text(message)),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    if (visibleIds.isEmpty) return Center(child: Text(scopeEmptyLabel ?? emptyLabel));

    final sprints = {for (final sprint in plan.sprints) sprint.id: sprint};
    final periods = <String, String?>{};
    String? periodFor(Sprint sprint) => periods.putIfAbsent(
          sprint.id,
          () => _formatPeriod(sprint, persianCalendar),
        );
    final needle = PersianSearch.compact(query);
    var eligible = 0;
    var matchingOutcome = 0;
    final sortByName = order == SprintReviewOrder.nameAscending ||
        order == SprintReviewOrder.nameDescending;
    final sortTasks = order == SprintReviewOrder.taskAscending ||
        order == SprintReviewOrder.taskDescending;
    final sprintNames = <String, List<String>>{};
    final results = <_ReviewTask>[];
    final planningIds = scope == SprintReviewScope.planning
        ? _planningSprintIds(plan)
        : null;
    for (final id in visibleIds) {
      if (!sprintReviewIncludes(plan, id, scope, planningIds: planningIds)) {
        continue;
      }
      eligible++;
      final sprint = sprints[plan.assignments[id]];
      if (!sprintCloseOutcomeIncludes(sprint, id, outcome)) continue;
      matchingOutcome++;
      final loadedTitle = titles[id]?.trim();
      final title = loadedTitle == null || loadedTitle.isEmpty ? untitledLabel : loadedTitle;
      final sprintName = sprint?.name;
      // The visual fallback isn't stored text. Searching for it must not
      // return unloaded or empty titles, but a real title may use those words.
      final searchLabel = searchBySprintName ? sprintName : loadedTitle;
      if (needle.isEmpty ||
          (searchLabel != null && PersianSearch.compact(searchLabel).contains(needle))) {
        results.add((
          id: id,
          title: title,
          start: sprint?.start,
          nameKey: sortByName && sprint != null
              ? sprintNames.putIfAbsent(
                  sprint.id,
                  () => PersianSearch.naturalSortKey(sprint.name),
                )
              : null,
          taskKey: sortTasks && loadedTitle != null && loadedTitle.isNotEmpty
              ? PersianSearch.naturalSortKey(loadedTitle)
              : null,
          index: results.length,
        ),);
      }
    }
    if (results.isEmpty) {
      final message = eligible == 0
          ? scopeEmptyLabel ?? emptyLabel
          : matchingOutcome == 0 ? outcomeEmptyLabel ?? noMatchLabel
          : searchBySprintName ? noSprintMatchLabel ?? noMatchLabel : noMatchLabel;
      return Center(child: Text(message));
    }

    if (order == SprintReviewOrder.view && scope == SprintReviewScope.planning) {
      int phaseRank(_ReviewTask row) => switch (sprints[plan.assignments[row.id]]?.phase) {
        SprintPhase.active => 0,
        SprintPhase.planned => 1,
        SprintPhase.closed => 2,
        null => 3,
      };
      results.sort((a, b) {
        final comparison = phaseRank(a).compareTo(phaseRank(b));
        return comparison == 0 ? a.index.compareTo(b.index) : comparison;
      });
    } else if (sortTasks) {
      // Keep other sprints and the backlog in their original slots.
      final bySprint = <String?, List<_ReviewTask>>{};
      for (final row in results) {
        (bySprint[plan.assignments[row.id]] ??= []).add(row);
      }
      for (final tasks in bySprint.values) {
        final slots = tasks.map((row) => row.index).toList(growable: false);
        tasks.sort((a, b) {
          final first = a.taskKey;
          final second = b.taskKey;
          final firstMissing = first == null || first.isEmpty;
          final secondMissing = second == null || second.isEmpty;
          if (firstMissing != secondMissing) return firstMissing ? 1 : -1;
          if (first == null || second == null || firstMissing) {
            return a.index.compareTo(b.index);
          }
          final comparison = PersianSearch.compareNaturalKeys(first, second);
          if (comparison == 0) return a.index.compareTo(b.index);
          return order == SprintReviewOrder.taskAscending
              ? comparison
              : -comparison;
        });
        for (var index = 0; index < slots.length; index++) {
          results[slots[index]] = tasks[index];
        }
      }
    } else if (order != SprintReviewOrder.view) {
      results.sort((a, b) {
        if (sortByName) {
          final first = a.nameKey;
          final second = b.nameKey;
          if (first == null || second == null) {
            if (first == null && second == null) {
              return a.index.compareTo(b.index);
            }
            return first == null ? 1 : -1;
          }
          final comparison = PersianSearch.compareNaturalKeys(first, second);
          if (comparison == 0) return a.index.compareTo(b.index);
          return order == SprintReviewOrder.nameAscending
              ? comparison
              : -comparison;
        }
        final first = a.start;
        final second = b.start;

        if (first == second) return a.index.compareTo(b.index);
        if (first == null) return 1;
        if (second == null) return -1;
        return order == SprintReviewOrder.startOld
            ? first.compareTo(second)
            : second.compareTo(first);
      });
    }

    final formatter = formatCloseCounts;
    String? closeSummary;
    if (scope == SprintReviewScope.closed && formatter != null) {
      var finished = 0;
      var unfinished = 0;
      var unknown = 0;
      for (final row in results) {
        final sprint = sprints[plan.assignments[row.id]];
        switch (sprintCompletionAtClose(sprint, row.id)) {
          case true:
            finished++;
          case false:
            unfinished++;
          case null:
            unknown++;
        }
      }
      closeSummary = formatter(
        (finished: finished, unfinished: unfinished, unknown: unknown),
      );
    }
    final header = closeSummary;
    final headerCount = header == null ? 0 : 1;

    final list = ListView.builder(
      key: const ValueKey('sprint-visible-review'),
      itemCount: results.length + headerCount,
      itemBuilder: (context, index) {
        if (header != null && index == 0) {
          return Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(16, 8, 16, 4),
            child: Text(header, style: Theme.of(context).textTheme.bodySmall),
          );
        }
        final row = results[index - headerCount];
        final sprint = sprints[plan.assignments[row.id]];
        final period = sprint == null ? null : periodFor(sprint);
        final name = sprint?.name ?? backlogLabel;
        final planningLabel = _planningLabel(sprint);

        final labels = closedResultLabels;
        String? closedResult;
        if (sprint != null && sprint.phase == SprintPhase.closed && labels != null) {
          closedResult = switch (sprintCompletionAtClose(sprint, row.id)) {
            true => labels.done,
            false => labels.unfinished,
            null => labels.unknown,
          };
        }

        return ListTile(
          key: ValueKey(row.id),
          onTap: onOpen == null ? null : () => onOpen?.call(row.id),
          dense: true,
          title: Text(row.title, maxLines: 1, overflow: TextOverflow.ellipsis),
          isThreeLine: period != null || closedResult != null,
          subtitle: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                planningLabel == null ? name : '$planningLabel · $name',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              if (period != null)
                Text(period, maxLines: 1, overflow: TextOverflow.ellipsis),
              if (closedResult != null) Text(closedResult),
            ],
          ),
        );
      },
    );
    final labels = copyLabels;
    final formatCounts = formatSearchCounts;
    final searchSummary = searchBySprintName && needle.isNotEmpty && formatCounts != null
        ? formatCounts(
            results.map((row) => plan.assignments[row.id]).whereType<String>().toSet().length,
            results.length,
          )
        : null;
    final canCopy = labels != null && formatCopyGroup != null;
    if (!canCopy && searchSummary == null) return list;

    return Column(
      children: [
        if (searchSummary != null)
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: Padding(
              padding: const EdgeInsetsDirectional.fromSTEB(16, 8, 16, 4),
              child: Semantics(
                liveRegion: true,
                child: Text(searchSummary, style: Theme.of(context).textTheme.bodySmall),
              ),
            ),
          ),
        if (labels != null && canCopy)
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton.icon(
              onPressed: () => _copyReview(context, results),
              icon: const Icon(Icons.copy),
              label: Text(labels.action),
            ),
          ),
        Expanded(child: list),
      ],
    );
  }
}
