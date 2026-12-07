/// Reads the Web List tint marker only for the selected color field.
bool listColorMatchesUnchecked({
  required Object? colorFieldId,
  required Object? uncheckedForFieldId,
}) =>
    colorFieldId is String &&
    colorFieldId.isNotEmpty &&
    colorFieldId == uncheckedForFieldId;

enum ListCheckboxTint { checked, unchecked }

/// A missing cell value cannot be distinguished from pending data here.
ListCheckboxTint? listCheckboxTint({
  required bool? checked,
  required bool matchUnchecked,
}) {
  if (checked == null || checked == matchUnchecked) return null;
  return checked ? ListCheckboxTint.checked : ListCheckboxTint.unchecked;
}

/// Prepares only the List color portion of a view update.
Map<String, dynamic> applyListColorFieldSettings(
  Map<String, dynamic> current, {
  required String? fieldId,
  bool? matchUnchecked,
}) {
  final next = {...current};
  if (matchUnchecked != null) {
    if (fieldId == null || fieldId.isEmpty || current['color_field_id'] != fieldId) {
      throw StateError('The List color field changed');
    }
    if (matchUnchecked) {
      next['color_unchecked_for_field_id'] = fieldId;
    } else {
      next.remove('color_unchecked_for_field_id');
    }
  } else {
    if (fieldId == null) {
      next.remove('color_field_id');
    } else {
      next['color_field_id'] = fieldId;
    }
    if (!listColorMatchesUnchecked(
      colorFieldId: next['color_field_id'],
      uncheckedForFieldId: next['color_unchecked_for_field_id'],
    )) {
      next.remove('color_unchecked_for_field_id');
    }
  }
  return next;
}
