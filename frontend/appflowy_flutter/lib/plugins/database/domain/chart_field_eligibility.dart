import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';

/// Keeps unreadable computed metadata from exposing backing RichText values
/// through chart categories, filters, series, or row details.
bool isChartFieldSelectable({
  required FieldType fieldType,
  required bool isComputed,
  required bool protectRichText,
}) =>
    !isComputed &&
    !(fieldType == FieldType.RichText && protectRichText);
