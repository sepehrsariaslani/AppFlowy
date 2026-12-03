/// A bounded client-side index of successfully written form rows. This is
/// reporting metadata, not an authorization, audit, or idempotency mechanism.
const formResponseReceiptsKey = 'database_form_response_receipts';
const maxFormResponseReceipts = 1000;

class FormResponseReceipt {
  const FormResponseReceipt({
    required this.rowId,
    required this.submittedAt,
    this.respondentId,
    this.activeQuestionIds,
  });

  final String rowId;
  final DateTime submittedAt;
  /// Optional account ID, volunteered by the respondent; not server attestation.
  final String? respondentId;
  /// Null for legacy receipts. No answer contents are stored in view extra.
  final List<String>? activeQuestionIds;

  Map<String, dynamic> toJson() => {
        'row_id': rowId,
        'submitted_at_ms': submittedAt.millisecondsSinceEpoch,
        if (respondentId != null) 'respondent_id': respondentId,
        if (activeQuestionIds != null) 'active_question_ids': activeQuestionIds,
      };

  factory FormResponseReceipt.fromJson(Object? value) {
    if (value is! Map ||
        value['row_id'] is! String ||
        (value['row_id'] as String).isEmpty ||
        (value['row_id'] as String).length > 128 ||
        value['submitted_at_ms'] is! int) {
      throw const FormatException('Invalid form response receipt');
    }
    final milliseconds = value['submitted_at_ms'] as int;
    if (milliseconds < 0 || milliseconds > 8640000000000000) {
      throw const FormatException('Invalid response timestamp');
    }
    final respondent = value['respondent_id'];
    final active = value['active_question_ids'];
    if (respondent != null && (respondent is! String || !RegExp(r'^[1-9][0-9]{0,18}
      submittedAt: DateTime.fromMillisecondsSinceEpoch(milliseconds, isUtc: true),
    );
  }
}

class FormResponseReceipts {
  FormResponseReceipts._(this.viewId, Iterable<FormResponseReceipt> entries)
      : entries = List.unmodifiable(entries);

  final String viewId;
  final List<FormResponseReceipt> entries;

  static FormResponseReceipts read(
    Map<dynamic, dynamic> extra, {
    required String viewId,
  }) {
    if (!extra.containsKey(formResponseReceiptsKey)) {
      return FormResponseReceipts._(viewId, []);
    }
    final raw = extra[formResponseReceiptsKey];
    if (raw is! Map ||
        raw['version'] != 1 ||
        raw['view_id'] is! String ||
        (raw['view_id'] as String).isEmpty ||
        raw['entries'] is! List) {
      throw const FormatException('Unsupported form response index');
    }

    // Duplicate View clones extra. Never attribute source-view submissions to
    // the duplicate, even if it points to the same physical database.
    if (raw['view_id'] != viewId) {
      return FormResponseReceipts._(viewId, []);
    }
    final values = raw['entries'] as List;
    if (values.length > maxFormResponseReceipts) {
      throw const FormatException('Form response index exceeds limit');
    }
    final entries = values.map(FormResponseReceipt.fromJson).toList();
    final ids = <String>{};
    if (entries.any((entry) => !ids.add(entry.rowId))) {
      throw const FormatException('Duplicate form response receipt');
    }
    return FormResponseReceipts._(viewId, entries);
  }

  /// A retry only adds the same row ID once; never evict earlier responses.
  FormResponseReceipts add(FormResponseReceipt receipt) {
    if (entries.any((entry) => entry.rowId == receipt.rowId)) return this;
    if (entries.length >= maxFormResponseReceipts) {
      throw StateError('Form response index is full');
    }
    final validated = FormResponseReceipt.fromJson(receipt.toJson());
    return FormResponseReceipts._(viewId, [...entries, validated]);
  }

  Map<String, dynamic> toJson() => {
        'version': 1,
        'view_id': viewId,
        'entries': entries.map((entry) => entry.toJson()).toList(),
      };

  /// Only include rows actually returned by the authorized database query.
  List<FormResponseReceipt> matchingRows(Iterable<String> rowIds) {
    final available = rowIds.toSet();
    return entries.where((entry) => available.contains(entry.rowId)).toList()
      ..sort((a, b) => b.submittedAt.compareTo(a.submittedAt));
  }
}

class FormResponseDay {
  const FormResponseDay(this.date, this.count);

  final DateTime date;
  final int count;
}

/// Seven calendar days in the user's local timezone, oldest first. Using
/// calendar dates instead of subtracting 24h handles DST transitions.
List<FormResponseDay> formResponseLastSevenDays(
  Iterable<FormResponseReceipt> entries,
  DateTime now,
) {
  final local = now.toLocal();
  final counts = <DateTime, int>{};
  for (final entry in entries) {
    final date = entry.submittedAt.toLocal();
    final day = DateTime(date.year, date.month, date.day);
    counts[day] = (counts[day] ?? 0) + 1;
  }
  return [
    for (var offset = 6; offset >= 0; offset--)
      FormResponseDay(
        DateTime(local.year, local.month, local.day - offset),
        counts[DateTime(local.year, local.month, local.day - offset)] ?? 0,
      ),
  ];
}
).hasMatch(respondent))) {
      throw const FormatException('Invalid respondent identifier');
    }
    if (active != null && (active is! List || active.length > 200 ||
        active.any((id) => id is! String || id.isEmpty || id.length > 128) ||
        active.toSet().length != active.length)) {
      throw const FormatException('Invalid response question identifiers');
    }
    return FormResponseReceipt(
      respondentId: respondent as String?,
      activeQuestionIds: active == null ? null : List<String>.unmodifiable(active as List),
      rowId: value['row_id'] as String,
      submittedAt: DateTime.fromMillisecondsSinceEpoch(milliseconds, isUtc: true),
    );
  }
}

class FormResponseReceipts {
  FormResponseReceipts._(this.viewId, Iterable<FormResponseReceipt> entries)
      : entries = List.unmodifiable(entries);

  final String viewId;
  final List<FormResponseReceipt> entries;

  static FormResponseReceipts read(
    Map<dynamic, dynamic> extra, {
    required String viewId,
  }) {
    if (!extra.containsKey(formResponseReceiptsKey)) {
      return FormResponseReceipts._(viewId, []);
    }
    final raw = extra[formResponseReceiptsKey];
    if (raw is! Map ||
        raw['version'] != 1 ||
        raw['view_id'] is! String ||
        (raw['view_id'] as String).isEmpty ||
        raw['entries'] is! List) {
      throw const FormatException('Unsupported form response index');
    }

    // Duplicate View clones extra. Never attribute source-view submissions to
    // the duplicate, even if it points to the same physical database.
    if (raw['view_id'] != viewId) {
      return FormResponseReceipts._(viewId, []);
    }
    final values = raw['entries'] as List;
    if (values.length > maxFormResponseReceipts) {
      throw const FormatException('Form response index exceeds limit');
    }
    final entries = values.map(FormResponseReceipt.fromJson).toList();
    final ids = <String>{};
    if (entries.any((entry) => !ids.add(entry.rowId))) {
      throw const FormatException('Duplicate form response receipt');
    }
    return FormResponseReceipts._(viewId, entries);
  }

  /// A retry only adds the same row ID once; never evict earlier responses.
  FormResponseReceipts add(FormResponseReceipt receipt) {
    if (entries.any((entry) => entry.rowId == receipt.rowId)) return this;
    if (entries.length >= maxFormResponseReceipts) {
      throw StateError('Form response index is full');
    }
    final validated = FormResponseReceipt.fromJson(receipt.toJson());
    return FormResponseReceipts._(viewId, [...entries, validated]);
  }

  Map<String, dynamic> toJson() => {
        'version': 1,
        'view_id': viewId,
        'entries': entries.map((entry) => entry.toJson()).toList(),
      };

  /// Only include rows actually returned by the authorized database query.
  List<FormResponseReceipt> matchingRows(Iterable<String> rowIds) {
    final available = rowIds.toSet();
    return entries.where((entry) => available.contains(entry.rowId)).toList()
      ..sort((a, b) => b.submittedAt.compareTo(a.submittedAt));
  }
}

class FormResponseDay {
  const FormResponseDay(this.date, this.count);

  final DateTime date;
  final int count;
}

/// Seven calendar days in the user's local timezone, oldest first. Using
/// calendar dates instead of subtracting 24h handles DST transitions.
List<FormResponseDay> formResponseLastSevenDays(
  Iterable<FormResponseReceipt> entries,
  DateTime now,
) {
  final local = now.toLocal();
  final counts = <DateTime, int>{};
  for (final entry in entries) {
    final date = entry.submittedAt.toLocal();
    final day = DateTime(date.year, date.month, date.day);
    counts[day] = (counts[day] ?? 0) + 1;
  }
  return [
    for (var offset = 6; offset >= 0; offset--)
      FormResponseDay(
        DateTime(local.year, local.month, local.day - offset),
        counts[DateTime(local.year, local.month, local.day - offset)] ?? 0,
      ),
  ];
}
