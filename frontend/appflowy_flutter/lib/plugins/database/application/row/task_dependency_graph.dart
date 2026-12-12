import 'dart:collection';

typedef TaskScheduleDates = ({
  DateTime start,
  DateTime end,
  bool startTimed,
  bool endTimed,
});

typedef TaskScheduleConflict = ({String prerequisiteId, String taskId});

/// Finish-to-start dependency graph: each task maps to its prerequisites.
/// Stored row IDs refer to existing database rows, not copies of tasks.
class TaskDependencyGraph {
  factory TaskDependencyGraph.empty() => TaskDependencyGraph._({}, enabled: false);

  factory TaskDependencyGraph.read(Map<dynamic, dynamic> extra) {
    final raw = extra[metadataKey];
    if (raw == null) return TaskDependencyGraph.empty();
    if (raw is! Map || raw['version'] != 1 || raw['prerequisites'] is! Map ||
        (raw['enabled'] != null && raw['enabled'] is! bool)) {
      throw const FormatException('Unsupported dependency metadata');
    }
    final values = <String, Set<String>>{};
    for (final entry in (raw['prerequisites'] as Map).entries) {
      final task = entry.key;
      final ids = entry.value;
      if (task is! String || task.isEmpty || ids is! List) {
        throw const FormatException('Invalid dependency entry');
      }
      final incoming = <String>{};
      for (final id in ids) {
        if (id is! String || id.isEmpty || id == task || !incoming.add(id)) {
          throw const FormatException('Invalid dependency edge');
        }
      }
      if (incoming.isNotEmpty) values[task] = incoming;
    }
    final graph = TaskDependencyGraph._(values, enabled: raw['enabled'] as bool? ?? values.isNotEmpty);
    graph.topologicalOrder();
    return graph;
  }

  TaskDependencyGraph._(Map<String, Set<String>> values, {required this.enabled})
      : prerequisites = Map.unmodifiable(values.map(
          (id, ids) => MapEntry(id, Set<String>.unmodifiable(ids)),
        ),);

  static const metadataKey = 'databaseTaskDependenciesV1';
  final Map<String, Set<String>> prerequisites;
  final bool enabled;

  Set<String> before(String task) => prerequisites[task] ?? const <String>{};
  Set<String> after(String task) => {
    for (final entry in prerequisites.entries)
      if (entry.value.contains(task)) entry.key,
  };

  bool has(String task, String prerequisite) => before(task).contains(prerequisite);

  /// Iterative traversal avoids recursion limits for deep dependency chains.
  bool canAdd(String task, String prerequisite) {
    if (task.isEmpty || prerequisite.isEmpty || task == prerequisite ||
        has(task, prerequisite)) {
      return false;
    }
    final pending = <String>[prerequisite];
    final seen = <String>{};
    while (pending.isNotEmpty) {
      final current = pending.removeLast();
      if (current == task) return false;
      if (seen.add(current)) pending.addAll(before(current));
    }
    return true;
  }

  TaskDependencyGraph change(String task, String prerequisite, {required bool add}) {
    if (add && !canAdd(task, prerequisite)) {
      throw const FormatException('Duplicate or cyclic dependency');
    }
    final values = prerequisites.map((id, ids) => MapEntry(id, ids.toSet()));
    if (add) {
      (values[task] ??= <String>{}).add(prerequisite);
    } else {
      values[task]?.remove(prerequisite);
      if (values[task]?.isEmpty == true) values.remove(task);
    }
    return TaskDependencyGraph._(values, enabled: true);
  }

  List<String> topologicalOrder() {
    final incoming = <String, int>{};
    final outgoing = <String, List<String>>{};
    for (final entry in prerequisites.entries) {
      incoming[entry.key] = entry.value.length;
      for (final parent in entry.value) {
        incoming.putIfAbsent(parent, () => 0);
        (outgoing[parent] ??= []).add(entry.key);
      }
    }
    final ready = Queue<String>.of(
      incoming.entries.where((e) => e.value == 0).map((e) => e.key),
    );
    final ordered = <String>[];
    while (ready.isNotEmpty) {
      final id = ready.removeFirst();
      ordered.add(id);
      for (final dependent in outgoing[id] ?? const <String>[]) {
        final count = incoming[dependent]! - 1;
        incoming[dependent] = count;
        if (count == 0) ready.add(dependent);
      }
    }
    if (ordered.length != incoming.length) {
      throw const FormatException('Cyclic task dependencies');
    }
    return ordered;
  }

  /// Missing dates are unknown, not assumed to be satisfied.
  /// Date-only values use inclusive calendar days; timed values compare instants.
  static bool overlaps(DateTime taskStart, DateTime prerequisiteEnd, {
    required bool timed,
  }) {
    if (timed) return taskStart.isBefore(prerequisiteEnd);
    final start = DateTime.utc(taskStart.year, taskStart.month, taskStart.day);
    final end = DateTime.utc(prerequisiteEnd.year, prerequisiteEnd.month, prerequisiteEnd.day);
    return !start.isAfter(end);
  }

  /// Only dated tasks represented in the current projection can be reported.
  /// A missing or filtered prerequisite stays unknown rather than being exposed.
  List<TaskScheduleConflict> scheduleConflicts(
    Map<String, TaskScheduleDates> visibleDates,
  ) {
    if (!enabled) return const [];
    final conflicts = <TaskScheduleConflict>[];
    for (final entry in visibleDates.entries) {
      final task = entry.value;
      for (final id in before(entry.key)) {
        final prerequisite = visibleDates[id];
        if (prerequisite != null &&
            overlaps(
              task.start,
              prerequisite.end,
              timed: task.startTimed && prerequisite.endTimed,
            )) {
          conflicts.add((prerequisiteId: id, taskId: entry.key));
        }
      }
    }
    return conflicts;
  }

  TaskDependencyGraph setEnabled(bool value) => TaskDependencyGraph._(prerequisites, enabled: value);

  void write(Map<String, dynamic> extra) {
    final previous = extra[metadataKey];
    extra[metadataKey] = {
      if (previous is Map) ...Map<String, dynamic>.from(previous),
      'version': 1,
      'enabled': enabled,
      'prerequisites': prerequisites.map((id, ids) => MapEntry(id, ids.toList()..sort())),
    };
  }
}
