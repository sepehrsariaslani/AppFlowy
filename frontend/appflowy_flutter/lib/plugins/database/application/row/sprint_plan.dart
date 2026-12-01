import 'dart:convert';

import 'package:collection/collection.dart';

enum SprintPhase { planned, active, closed }

class Sprint {
  const Sprint({required this.id, required this.name, required this.start,
    required this.end, this.phase = SprintPhase.planned,
    this.closedTotal, this.closedDone});
  final String id;
  final String name;
  final String start;
  final String end;
  final SprintPhase phase;
  final int? closedTotal;
  final int? closedDone;

  static bool validDay(String value) {
    if (!RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(value)) return false;
    final date = DateTime.tryParse(value);
    return date != null && day(date) == value;
  }

  static String day(DateTime date) =>
      '${date.year.toString().padLeft(4,'0')}-${date.month.toString().padLeft(2,'0')}-${date.day.toString().padLeft(2,'0')}';

  factory Sprint.read(Map raw) {
    final id = raw['id'], name = raw['name'], start = raw['start'], end = raw['end'];
    final phase = SprintPhase.values.where((p) => p.name == raw['phase']).firstOrNull;
    final total = raw['closedTotal'], done = raw['closedDone'];
    if (id is! String || id.isEmpty || name is! String || name.trim().isEmpty ||
        start is! String || end is! String || !validDay(start) || !validDay(end) ||
        start.compareTo(end) > 0 || phase == null ||
        (phase == SprintPhase.closed &&
            (total is! int || done is! int || done < 0 || total < done)) ||
        (phase != SprintPhase.closed && (total != null || done != null))) {
      throw const FormatException('Invalid sprint');
    }
    return Sprint(id:id,name:name,start:start,end:end,phase:phase,
      closedTotal:total as int?,closedDone:done as int?);
  }

  Map<String,dynamic> toJson() => {
    'id':id,'name':name,'start':start,'end':end,'phase':phase.name,
    if (closedTotal != null) 'closedTotal':closedTotal,
    if (closedDone != null) 'closedDone':closedDone,
  };

  Sprint activate() => Sprint(id:id,name:name,start:start,end:end,phase:SprintPhase.active);
  Sprint close(int total,int done) => Sprint(id:id,name:name,start:start,end:end,
    phase:SprintPhase.closed,closedTotal:total,closedDone:done);
}

/// Each real row belongs to at most one sprint; missing assignments are backlog.
/// Closed sprints retain completed rows and an immutable historical count.
class SprintPlan {
  SprintPlan._(List<Sprint> sprints, Map<String,String> assignments, this.doneField)
      : sprints = List.unmodifiable(sprints), assignments = Map.unmodifiable(assignments);

  static const metadataKey = 'databaseSprintsV1';
  final List<Sprint> sprints;
  final Map<String,String> assignments;
  final String? doneField;

  factory SprintPlan.empty() => SprintPlan._([],{},null);

  factory SprintPlan.read(Map extra) {
    final raw = extra[metadataKey];
    if (raw == null) return SprintPlan.empty();
    if (raw is! Map || raw['version'] != 1 || raw['sprints'] is! List ||
        raw['assignments'] is! Map ||
        (raw['doneField'] != null && (raw['doneField'] is! String ||
          (raw['doneField'] as String).isEmpty))) {
      throw const FormatException('Unsupported sprint metadata');
    }
    final sprints = <Sprint>[];
    final ids = <String>{};
    for (final item in raw['sprints'] as List) {
      if (item is! Map) throw const FormatException('Invalid sprint entry');
      final sprint = Sprint.read(item);
      if (!ids.add(sprint.id)) throw const FormatException('Duplicate sprint');
      sprints.add(sprint);
    }
    if (sprints.where((s)=>s.phase == SprintPhase.active).length > 1) {
      throw const FormatException('Multiple active sprints');
    }
    final assignments = <String,String>{};
    for (final entry in (raw['assignments'] as Map).entries) {
      if (entry.key is! String || (entry.key as String).isEmpty ||
          entry.value is! String || !ids.contains(entry.value)) {
        throw const FormatException('Invalid sprint assignment');
      }
      assignments[entry.key as String] = entry.value as String;
    }
    return SprintPlan._(sprints,assignments,raw['doneField'] as String?);
  }

  Sprint? get active => sprints.where((s)=>s.phase == SprintPhase.active).firstOrNull;
  Sprint? find(String? id) => sprints.where((s)=>s.id == id).firstOrNull;
  Set<String> rows(String id) => {
    for (final entry in assignments.entries) if (entry.value == id) entry.key,
  };

  SprintPlan create(Sprint draft) {
    final sprint = Sprint.read(draft.toJson());
    if (find(sprint.id) != null || sprint.phase != SprintPhase.planned) {
      throw StateError('Invalid new sprint');
    }
    return SprintPlan._([...sprints,sprint],assignments,doneField);
  }

  SprintPlan edit(Sprint draft) {
    final existing = find(draft.id);
    if (existing == null || existing.phase == SprintPhase.closed) {
      throw StateError('Closed or missing sprint');
    }
    final updated = Sprint.read({
      ...draft.toJson(),
      'phase': existing.phase.name,
    });
    return SprintPlan._(
      sprints.map((s) => s.id == updated.id ? updated : s).toList(),
      assignments, doneField,
    );
  }

  SprintPlan configure(String field) {
    if (field.isEmpty) throw ArgumentError('Empty completion field');
    return SprintPlan._(sprints,assignments,field);
  }

  SprintPlan assign(String row, String? sprintId) {
    if (row.isEmpty || (sprintId != null &&
        (find(sprintId) == null || find(sprintId)!.phase == SprintPhase.closed)) ||
        find(assignments[row])?.phase == SprintPhase.closed) {
      throw StateError('Cannot change a closed or missing sprint');
    }
    final next = Map<String,String>.of(assignments);
    if (sprintId == null) {
      next.remove(row);
    } else {
      next[row] = sprintId;
    }
    return SprintPlan._(sprints,next,doneField);
  }

  SprintPlan start(String id) {
    if (active != null || find(id)?.phase != SprintPhase.planned) {
      throw StateError('Only one active sprint is allowed');
    }
    return SprintPlan._(sprints.map((s)=>s.id==id?s.activate():s).toList(),assignments,doneField);
  }

  /// Requires a complete status snapshot. Missing/unknown rows must be resolved
  /// before closing; the caller explicitly chooses the unfinished destination.
  SprintPlan finish(String id, Map<String,bool?> completion, String? rollover) {
    final members = rows(id);
    if (active?.id != id || doneField == null ||
        completion.length != members.length || !members.every(completion.containsKey) ||
        completion.values.any((v)=>v==null) ||
        (rollover != null && find(rollover)?.phase != SprintPhase.planned)) {
      throw StateError('Incomplete close snapshot or invalid destination');
    }
    final next = Map<String,String>.of(assignments);
    var done = 0;
    for (final row in members) {
      if (completion[row] == true) {
        done++;
      } else if (rollover == null) {
        next.remove(row);
      } else {
        next[row] = rollover;
      }
    }
    return SprintPlan._(sprints.map((s)=>s.id==id?s.close(members.length,done):s).toList(),
      next,doneField);
  }

  Map<String,dynamic> toJson() => {
    'version':1,
    'sprints':sprints.map((s)=>s.toJson()).toList(),
    'assignments':{for(final id in (assignments.keys.toList()..sort())) id:assignments[id]},
    'doneField':doneField,
  };

  String get fingerprint => jsonEncode(toJson());
  void write(Map<String,dynamic> extra) {
    final prior = extra[metadataKey];
    extra[metadataKey] = {
      if (prior is Map) ...Map<String,dynamic>.from(prior),
      ...toJson(),
    };
  }
}
