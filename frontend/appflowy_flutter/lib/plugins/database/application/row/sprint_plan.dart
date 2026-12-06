import 'dart:convert';

import 'package:collection/collection.dart';

enum SprintPhase { planned, active, closed }

class Sprint {
  const Sprint({required this.id, required this.name, required this.start,
    required this.end, this.phase = SprintPhase.planned,
    this.closedTotal, this.closedDone, this.closedCompletion});
  final String id;
  final String name;
  final String start;
  final String end;
  final SprintPhase phase;
  final int? closedTotal;
  final int? closedDone;
  final Map<String,bool>? closedCompletion;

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
    final history = raw['closedCompletion'];
    if (history != null && (history is! Map || history.entries.any((e) => e.key is! String || e.value is! bool))) {
      throw const FormatException('Invalid sprint completion history');
    }
    if (id is! String || id.isEmpty || name is! String || name.trim().isEmpty ||
        start is! String || end is! String || !validDay(start) || !validDay(end) ||
        start.compareTo(end) > 0 || phase == null ||
        (phase == SprintPhase.closed &&
            (total is! int || done is! int || done < 0 || total < done)) ||
        (phase != SprintPhase.closed && (total != null || done != null))) {
      throw const FormatException('Invalid sprint');
    }
    return Sprint(id:id,name:name,start:start,end:end,phase:phase,
      closedTotal:total as int?,closedDone:done as int?,
      closedCompletion:history == null ? null : Map<String,bool>.unmodifiable(Map<String,bool>.from(history as Map)));
  }

  Map<String,dynamic> toJson() => {
    'id':id,'name':name,'start':start,'end':end,'phase':phase.name,
    if (closedTotal != null) 'closedTotal':closedTotal,
    if (closedDone != null) 'closedDone':closedDone,
    if (closedCompletion != null) 'closedCompletion': {for(final id in (closedCompletion!.keys.toList()..sort())) id:closedCompletion![id]},
  };

  Sprint activate() => Sprint(id:id,name:name,start:start,end:end,phase:SprintPhase.active);
  Sprint close(Map<String,bool?> completion) => Sprint(id:id,name:name,start:start,end:end,
    phase:SprintPhase.closed,closedTotal:completion.length,
    closedDone:completion.values.where((v)=>v==true).length,
    closedCompletion:Map.unmodifiable(completion.map((k,v)=>MapEntry(k,v!))));
}

/// Saved counters describe the sprint, not any particular row.
bool? sprintCompletionAtClose(Sprint? sprint, String rowId) {
  if (sprint == null || sprint.phase != SprintPhase.closed) return null;
  return sprint.closedCompletion?[rowId];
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
  List<Sprint> get upcoming => sprints.where((s)=>s.phase==SprintPhase.planned).toList()
    ..sort((a,b)=>a.start.compareTo(b.start));
  Sprint? get last => (sprints.where((s)=>s.phase==SprintPhase.closed).toList()
    ..sort((a,b)=>b.end.compareTo(a.end))).firstOrNull;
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
  SprintPlan finish(String id, Map<String,bool?> completion, String? rollover, {bool keepUnfinished = false}) {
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
      } else if (keepUnfinished) {
        continue;
      } else if (rollover == null) {
        next.remove(row);
      } else {
        next[row] = rollover;
      }
    }
    return SprintPlan._(sprints.map((s)=>s.id==id?s.close(completion):s).toList(),
      next,doneField);
  }

  /// Finish, roll over and activate the next sprint in one metadata mutation.
  /// A successor is generated only when there is no other future sprint.
  SprintPlan finishAndAdvance(String id, Map<String,bool?> completion, {
    required Sprint nextDraft, required String unfinishedDestination, Sprint? futureDraft,
  }) {
    final current = active;
    if (current?.id != id || nextDraft.id == id ||
        nextDraft.start.compareTo(current!.end) <= 0 ||
        !['next','backlog','keep'].contains(unfinishedDestination)) {
      throw StateError('Invalid sprint transition');
    }
    final existing = find(nextDraft.id);
    if (existing != null && existing.phase != SprintPhase.planned) {
      throw StateError('Next sprint must be planned');
    }
    var plan = existing == null ? create(nextDraft) : edit(nextDraft);
    plan = plan.finish(id,completion,unfinishedDestination=='next'?nextDraft.id:null,
      keepUnfinished:unfinishedDestination=='keep').start(nextDraft.id);
    if (plan.upcoming.isEmpty) {
      if (futureDraft == null || futureDraft.start.compareTo(nextDraft.end)<=0) {
        throw StateError('A valid future sprint is required');
      }
      plan = plan.create(futureDraft);
    }
    return plan;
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
