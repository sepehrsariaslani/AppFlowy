import 'dart:convert';

import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';

/// Presentation marker only. The view remains a real native Grid database,
/// which also lets older clients open its underlying data without migration.
const standaloneFormViewKey = 'database_form_standalone';

String standaloneFormViewExtra({String? linkedSourceId}) => jsonEncode({
      standaloneFormViewKey: {
        'version': 1,
        if (linkedSourceId != null) 'linked_source_id': linkedSourceId,
      },
    });

bool isStandaloneFormView(ViewPB view) {
  if (view.layout != ViewLayoutPB.Grid || view.extra.isEmpty) return false;
  try {
    final extra = jsonDecode(view.extra);
    if (extra is! Map) return false;
    final value = extra[standaloneFormViewKey];
    if (value is! Map || value['version'] != 1) return false;
    final source = value['linked_source_id'];
    return source == null || (source is String && source.isNotEmpty && source == view.parentViewId && source != view.id);
  } catch (_) {
    return false;
  }
}

/// Null means an independent form, not a linked database view.
String? linkedFormSourceId(ViewPB view) {
  if (!isStandaloneFormView(view)) return null;
  final decoded = jsonDecode(view.extra) as Map;
  return decoded[standaloneFormViewKey]['linked_source_id'] as String?;
}
