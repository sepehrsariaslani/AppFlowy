import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/field_settings_entities.pbenum.dart';

import 'sizes.dart';

class GridLayout {
  static double viewportWidth(double intrinsicWidth, double availableWidth, {required bool fullWidth}) {
    if (!fullWidth || !availableWidth.isFinite) return intrinsicWidth;
    return intrinsicWidth > availableWidth ? intrinsicWidth : availableWidth;
  }

  static double headerWidth(double padding, List<FieldInfo> fields) {
    final fieldsWidth = fields
        .where(
          (element) =>
              element.visibility != null &&
              element.visibility != FieldVisibility.AlwaysHidden,
        )
        .fold<double>(0, (sum, field) => sum + (field.width?.toDouble() ?? 0));

    return fieldsWidth + padding + GridSize.newPropertyButtonWidth;
  }
}
