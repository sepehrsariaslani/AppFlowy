import 'package:appflowy/plugins/database/application/row/sprint_plan.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:flutter/material.dart';
import 'package:shamsi_date/shamsi_date.dart';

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
      RegExp(r'[0-9]'),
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

enum SprintReviewScope { all, active, planned, closed, backlog }
enum SprintReviewOrder { view, startNew, startOld }
enum SprintCloseOutcome { all, finished, unfinished, unknown }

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

bool sprintReviewIncludes(SprintPlan plan, String id, SprintReviewScope scope) =>
    switch (scope) {
      SprintReviewScope.all => true,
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

  for (final id in visibleIds) {
    final assigned = plan.assignments[id];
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
    this.closedResultLabels,
    this.persianCalendar = false,
    this.onOpen,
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
  final ({String done, String unfinished, String unknown})? closedResultLabels;
  final bool persianCalendar;
  final ValueChanged<String>? onOpen;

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
    final results = <({String id, String title, String? start, int index})>[];
    for (final id in visibleIds) {
      if (!sprintReviewIncludes(plan, id, scope)) continue;
      eligible++;
      final sprint = sprints[plan.assignments[id]];
      if (!sprintCloseOutcomeIncludes(sprint, id, outcome)) continue;
      matchingOutcome++;
      final loadedTitle = titles[id]?.trim();
      final title = loadedTitle == null || loadedTitle.isEmpty ? untitledLabel : loadedTitle;
      final sprintName = sprint?.name;
      final searchLabel = searchBySprintName ? sprintName : title;
      if (needle.isEmpty ||
          (searchLabel != null && PersianSearch.compact(searchLabel).contains(needle))) {
        results.add((id: id, title: title, start: sprint?.start, index: results.length));
      }
    }
    if (results.isEmpty) {
      final message = eligible == 0
          ? scopeEmptyLabel ?? emptyLabel
          : matchingOutcome == 0 ? outcomeEmptyLabel ?? noMatchLabel
          : searchBySprintName ? noSprintMatchLabel ?? noMatchLabel : noMatchLabel;
      return Center(child: Text(message));
    }

    if (order != SprintReviewOrder.view) {
      results.sort((a, b) {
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

    return ListView.builder(
      key: const ValueKey('sprint-visible-review'),
      itemCount: results.length,
      itemBuilder: (context, index) {
        final row = results[index];
        final sprint = sprints[plan.assignments[row.id]];
        final period = sprint == null ? null : periodFor(sprint);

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
              Text(sprint?.name ?? backlogLabel, maxLines: 1, overflow: TextOverflow.ellipsis),
              if (period != null)
                Text(period, maxLines: 1, overflow: TextOverflow.ellipsis),
              if (closedResult != null) Text(closedResult),
            ],
          ),
        );
      },
    );
  }
}
