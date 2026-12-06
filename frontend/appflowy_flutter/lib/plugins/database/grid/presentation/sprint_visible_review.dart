import 'package:appflowy/plugins/database/application/row/sprint_plan.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:flutter/material.dart';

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
