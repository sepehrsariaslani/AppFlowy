import 'dart:convert';

import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';

/// Presentation marker only. The view remains a real native Grid database,
/// which also lets older clients open its underlying data without migration.
const standaloneFormViewKey = 'database_form_standalone';

String standaloneFormViewExtra() => jsonEncode({
      standaloneFormViewKey: {'version': 1},
    });

bool isStandaloneFormView(ViewPB view) {
  if (view.layout != ViewLayoutPB.Grid || view.extra.isEmpty) return false;
  try {
    final extra = jsonDecode(view.extra);
    if (extra is! Map) return false;
    final value = extra[standaloneFormViewKey];
    return value is Map && value['version'] == 1;
  } catch (_) {
    return false;
  }
}
