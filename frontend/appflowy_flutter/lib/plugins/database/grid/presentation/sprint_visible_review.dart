import 'package:appflowy/plugins/database/application/row/sprint_plan.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:flutter/material.dart';

import 'timeline_calendar.dart';

/// Formats a civil date, not an instant that can shift in the local zone.
String? formatSprintReviewDay(String iso, {required bool persian}) {
  if (!RegExp(r'^\d{4}-\d{2}-\d{2}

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
    this.noSprintMatchLabel,
    this.persianCalendar = false,
    this.onOpen,
  });

  final SprintPlan plan;
  final Set<String> visibleIds;
  final Map<String, String> titles;
  final String query;
  final String backlogLabel, untitledLabel, emptyLabel, noMatchLabel;
  final bool searchBySprintName;
  final String? noSprintMatchLabel;
  final bool persianCalendar;
  final ValueChanged<String>? onOpen;

  @override
  Widget build(BuildContext context) {
    if (visibleIds.isEmpty) return Center(child: Text(emptyLabel));

    final sprints = {for (final sprint in plan.sprints) sprint.id: sprint};
    final periods = <String, String?>{};
    String? periodFor(Sprint sprint) => periods.putIfAbsent(
          sprint.id,
          () => _formatPeriod(sprint, persianCalendar),
        );
    final needle = PersianSearch.compact(query);
    final results = <({String id, String title})>[];
    for (final id in visibleIds) {
      final loadedTitle = titles[id]?.trim();
      final title = loadedTitle == null || loadedTitle.isEmpty ? untitledLabel : loadedTitle;
      final sprintName = sprints[plan.assignments[id]]?.name;
      final searchLabel = searchBySprintName ? sprintName : title;
      if (needle.isEmpty ||
          (searchLabel != null && PersianSearch.compact(searchLabel).contains(needle))) {
        results.add((id: id, title: title));
      }
    }
    if (results.isEmpty) {
      return Center(child: Text(searchBySprintName ? noSprintMatchLabel ?? noMatchLabel : noMatchLabel));
    }

    return ListView.builder(
      key: const ValueKey('sprint-visible-review'),
      itemCount: results.length,
      itemBuilder: (context, index) {
        final row = results[index];
        final sprint = sprints[plan.assignments[row.id]];
        final period = sprint == null ? null : periodFor(sprint);

        return ListTile(
          key: ValueKey(row.id),
          onTap: onOpen == null ? null : () => onOpen?.call(row.id),
          dense: true,
          title: Text(row.title, maxLines: 1, overflow: TextOverflow.ellipsis),
          isThreeLine: period != null,
          subtitle: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(sprint?.name ?? backlogLabel, maxLines: 1, overflow: TextOverflow.ellipsis),
              if (period != null)
                Text(period, maxLines: 1, overflow: TextOverflow.ellipsis),
            ],
          ),
        );
      },
    );
  }
}
).hasMatch(iso)) return null;
  final date = DateTime.tryParse('${iso}T00:00:00Z');
  if (date == null || !date.toIso8601String().startsWith('${iso}T')) return null;
  if (!persian) return iso;
  try {
    return TimelineCalendar.dateLabel(date);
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
    this.noSprintMatchLabel,
    this.onOpen,
  });

  final SprintPlan plan;
  final Set<String> visibleIds;
  final Map<String, String> titles;
  final String query;
  final String backlogLabel, untitledLabel, emptyLabel, noMatchLabel;
  final bool searchBySprintName;
  final String? noSprintMatchLabel;
  final ValueChanged<String>? onOpen;

  @override
  Widget build(BuildContext context) {
    if (visibleIds.isEmpty) return Center(child: Text(emptyLabel));

    final sprintNames = {for (final sprint in plan.sprints) sprint.id: sprint.name};
    final needle = PersianSearch.compact(query);
    final results = <({String id, String title})>[];
    for (final id in visibleIds) {
      final loadedTitle = titles[id]?.trim();
      final title = loadedTitle == null || loadedTitle.isEmpty ? untitledLabel : loadedTitle;
      final sprintName = sprintNames[plan.assignments[id]];
      final searchLabel = searchBySprintName ? sprintName : title;
      if (needle.isEmpty ||
          (searchLabel != null && PersianSearch.compact(searchLabel).contains(needle))) {
        results.add((id: id, title: title));
      }
    }
    if (results.isEmpty) {
      return Center(child: Text(searchBySprintName ? noSprintMatchLabel ?? noMatchLabel : noMatchLabel));
    }

    return ListView.builder(
      key: const ValueKey('sprint-visible-review'),
      itemCount: results.length,
      itemBuilder: (context, index) {
        final row = results[index];
        return ListTile(
          key: ValueKey(row.id),
          onTap: onOpen == null ? null : () => onOpen?.call(row.id),
          dense: true,
          title: Text(row.title, maxLines: 1, overflow: TextOverflow.ellipsis),
          subtitle: Text(
            sprintNames[plan.assignments[row.id]] ?? backlogLabel,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        );
      },
    );
  }
}
